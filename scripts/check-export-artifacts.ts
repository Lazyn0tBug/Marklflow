/**
 * 产物规格与强制点的直接对账门禁（无 JSON 契约中间层）：
 *
 * 1. 产物名单三方相等：引擎 `EXPORT_FORMATS` / `EXPORT_FORMAT_SPECS` === 原生 `export_formats!` === 本规格表。
 * 2. 后缀与 MIME 以 `EXPORT_FORMAT_SPECS` 与 `exportFile` 运行期输出为准。
 * 3. 每条 `INV-ART-*` 要求声明的强制点均真实存在，且至少有一处自动化强制点把编号写入命名位置。
 */

import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {exportFile} from '../src/application/exports/exportFile';
import {
  EXPORT_FORMATS,
  EXPORT_FORMAT_SPECS,
  type ExportFormat,
} from '../engine/src/model/exportFormats';
import {idInNamingPosition} from './check-contracts';
import {readFormatVocabulary} from './check-message-vocabulary';
import {ranDirectly, repoRoot} from './lib/paths';

const repo = repoRoot();

export interface ArtifactContract {
  id: string;
  extension: string;
  mime: string;
  implementation: readonly string[];
  requirements: readonly string[];
  requirementsPendingIn?: string;
}

export interface RequirementContract {
  id: string;
  text: string;
  checkedBy: readonly string[];
  pending?: readonly {where: string; unit: string}[];
}

export interface ArtifactsContract {
  version: number;
  artifacts: readonly ArtifactContract[];
  requirements: readonly RequirementContract[];
}

export const EXPORT_ARTIFACT_CONTRACT: ArtifactsContract = {
  version: 1,
  artifacts: [
    {
      id: 'editable-html',
      extension: '.markflow.html',
      mime: 'text/html',
      implementation: ['engine/src/export/htmlExporter.ts'],
      requirements: ['INV-ART-HTML-1', 'INV-ART-HTML-2', 'INV-ART-HTML-4', 'INV-ART-VER-1'],
    },
    {
      id: 'reading-html',
      extension: '.html',
      mime: 'text/html',
      implementation: ['engine/src/export/htmlExporter.ts'],
      requirements: ['INV-ART-HTML-1', 'INV-ART-HTML-3', 'INV-ART-HTML-4', 'INV-ART-VER-1'],
    },
    {
      id: 'print-pdf',
      extension: '.pdf',
      mime: 'application/pdf',
      implementation: [
        'engine/src/export/pdfExporter.ts',
        'src/platform/web/pdfDelivery.ts',
        'src-tauri/src/files/pdf.rs',
      ],
      requirements: ['INV-ART-PDF-1', 'INV-ART-PDF-2'],
    },
    {
      id: 'docx',
      extension: '.docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      implementation: ['engine/src/export/docxExporter.ts'],
      requirements: ['INV-ART-DOCX-1', 'INV-ART-DOCX-2', 'INV-ART-DOCX-3'],
    },
    {
      id: 'markdown',
      extension: '.md',
      mime: 'text/markdown',
      implementation: ['src/application/exports/plugins/markdownPlugin.ts'],
      requirements: ['INV-ART-MD-1'],
    },
    {
      id: 'markdown-bundle',
      extension: '.zip',
      mime: 'application/zip',
      implementation: ['engine/src/export/markdownBundle.ts'],
      requirements: ['INV-ART-ZIP-1', 'INV-ART-MDB-1', 'INV-ART-MDB-2', 'INV-ART-VER-1'],
    },
    {
      id: 'image-png',
      extension: '.png',
      mime: 'image/png',
      implementation: [
        'engine/src/export/imageCapture.ts',
        'src/platform/web/imageExport.ts',
        'src/platform/tauri/imageExport.ts',
      ],
      requirements: ['INV-ART-PNG-1'],
    },
    {
      id: 'image-avif',
      extension: '.avif',
      mime: 'image/avif',
      implementation: [
        'engine/src/export/imageCapture.ts',
        'src/platform/web/imageExport.ts',
        'src/platform/tauri/imageExport.ts',
        'src-tauri/src/image_encode.rs',
      ],
      requirements: ['INV-ART-AVIF-1', 'INV-ART-AVIF-2'],
    },
    {
      id: 'image-pages-png',
      extension: '.zip',
      mime: 'application/zip',
      implementation: [
        'engine/src/export/imageCapture.ts',
        'src/platform/web/imageExport.ts',
        'src/platform/tauri/imageExport.ts',
      ],
      requirements: ['INV-ART-ZIP-1', 'INV-ART-ZIP-2', 'INV-ART-PNG-1'],
    },
    {
      id: 'image-pages-avif',
      extension: '.zip',
      mime: 'application/zip',
      implementation: [
        'engine/src/export/imageCapture.ts',
        'src/platform/web/imageExport.ts',
        'src/platform/tauri/imageExport.ts',
        'src-tauri/src/image_encode.rs',
      ],
      requirements: ['INV-ART-ZIP-1', 'INV-ART-ZIP-2', 'INV-ART-AVIF-1', 'INV-ART-AVIF-2'],
    },
  ],
  requirements: [
    {
      id: 'INV-ART-PNG-1',
      text: 'PNG 字节以魔数开头（89 50 4E 47 0D 0A 1A 0A）',
      checkedBy: [
        'tests/e2e/image-export.spec.ts',
        'tests/e2e/image-capture.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-ZIP-1',
      text: 'ZIP 字节以本地文件头开头（PK 03 04）',
      checkedBy: [
        'tests/e2e/image-export.spec.ts',
        'tests/e2e/markdown-bundle.spec.ts',
        'tests/e2e/image-capture.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-ZIP-2',
      text: '分页图 ZIP 条目名为 <基名>_<三位页号>.<扩展名>，序号从 1 起',
      checkedBy: [
        'tests/e2e/image-export.spec.ts',
        'tests/e2e/image-capture.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-PDF-1',
      text: 'Web 根告知提交 PDF 输出请求，不承诺取消提示',
      checkedBy: [
        'tests/unit/export-service.test.ts',
        'tests/e2e/pdf-export.spec.ts',
        'tests/e2e/web-pdf-delivery.spec.ts',
      ],
    },
    {
      id: 'INV-ART-PDF-2',
      text: '桌面根仅在目标文件真实提交后报成功，取消报取消，失败保留原文件',
      checkedBy: [
        'src-tauri/src/files/pdf.rs',
        'tests/unit/export-service.test.ts',
        'docs/acceptance/ex-w0-native-manual-checklist-2026-11-01.md',
      ],
    },
    {
      id: 'INV-ART-HTML-1',
      text: 'HTML 产物是完整 HTML 文档（doctype/lang/charset/title）',
      checkedBy: [
        'tests/unit/html-export-contract.test.ts',
        'tests/e2e/html-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-HTML-2',
      text: '可编辑 HTML 携带 #markflow-source-payload 且可无损还原原文',
      checkedBy: [
        'tests/unit/html-export-contract.test.ts',
        'tests/e2e/html-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-HTML-3',
      text: '轻量阅读 HTML 不含源载荷脚本',
      checkedBy: [
        'tests/unit/html-export-contract.test.ts',
        'tests/e2e/html-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-HTML-4',
      text: 'HTML 产物包含正文文本',
      checkedBy: [
        'tests/unit/html-export-contract.test.ts',
        'tests/e2e/html-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-MD-1',
      text: 'markdown 产物字节与源文逐字相同',
      checkedBy: ['tests/unit/markdown-bundle.test.ts', 'tests/e2e/export-surface.spec.ts'],
    },
    {
      id: 'INV-ART-MDB-1',
      text: '资源包内含 document.md 且资源路径改写为 assets/<sha256>.<扩展名>',
      checkedBy: [
        'tests/unit/markdown-bundle.test.ts',
        'tests/e2e/markdown-bundle.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-MDB-2',
      text: '资源包内含 manifest.json 记录每个资源来源与哈希',
      checkedBy: [
        'tests/unit/markdown-bundle.test.ts',
        'tests/e2e/markdown-bundle.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-DOCX-1',
      text: 'DOCX 为包含 [Content_Types].xml 与 word/document.xml 的 OOXML ZIP 包',
      checkedBy: [
        'tests/e2e/docx-generate.spec.ts',
        'tests/e2e/review-docx.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-DOCX-2',
      text: 'DOCX word/document.xml 包含正文文本',
      checkedBy: [
        'tests/e2e/docx-generate.spec.ts',
        'tests/e2e/review-docx.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-DOCX-3',
      text: '公式降级为图片时在 word/media/ 下保留图像不丢内容',
      checkedBy: [
        'tests/e2e/docx-generate.spec.ts',
        'tests/e2e/review-docx.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-AVIF-1',
      text: 'AVIF 字节符合 ISO BMFF（ftyp 与 avif 品牌）',
      checkedBy: [
        'src-tauri/src/image_encode.rs',
        'tests/unit/image-encode.test.ts',
        'tests/e2e/image-encode.spec.ts',
        'tests/e2e/image-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-AVIF-2',
      text: 'AVIF 编码失败即报错，绝不静默退回 PNG',
      checkedBy: [
        'src-tauri/src/image_encode.rs',
        'tests/unit/image-encode.test.ts',
        'tests/e2e/image-encode.spec.ts',
        'tests/e2e/image-export.spec.ts',
        'tests/e2e/export-surface.spec.ts',
      ],
    },
    {
      id: 'INV-ART-VER-1',
      text: 'HTML 产物与 Markdown 资源包均携带引擎版本身份 engineVersion',
      checkedBy: ['tests/unit/export-content.test.ts', 'tests/unit/markdown-bundle.test.ts'],
    },
  ],
};

const unitShape = /^U\d+$/;

export function artifactGaps(
  contractFile: ArtifactsContract,
  webFormats: readonly string[],
  nativeFormats: readonly string[],
  fileExtension: (id: string) => {extension: string; mime: string},
  hasFile: (path: string) => boolean,
  fileText: (path: string) => string,
  checkNamingPosition = false,
): string[] {
  const problems: string[] = [];
  const ids = contractFile.artifacts.map((artifact) => artifact.id);

  for (const [label, list] of [
    ['原生侧', nativeFormats],
    ['前端', webFormats],
  ] as const) {
    for (const name of list) {
      if (!ids.includes(name)) problems.push(`${label}有产物「${name}」，规格表里没有`);
    }
  }
  for (const id of ids) {
    if (!webFormats.includes(id)) problems.push(`规格表有产物「${id}」，前端那份没有`);
    if (!nativeFormats.includes(id)) problems.push(`规格表有产物「${id}」，原生侧那份没有`);
  }
  if (new Set(ids).size !== ids.length) problems.push('规格表里产物重了');

  const requirementIds = contractFile.requirements.map((requirement) => requirement.id);
  if (new Set(requirementIds).size !== requirementIds.length)
    problems.push('规格表里要求的编号重了');

  for (const artifact of contractFile.artifacts) {
    const actual = fileExtension(artifact.id);
    if (actual.extension !== artifact.extension)
      problems.push(
        `产物「${artifact.id}」的后缀：规格写 ${artifact.extension}，实现给 ${actual.extension}`,
      );
    if (actual.mime !== artifact.mime)
      problems.push(
        `产物「${artifact.id}」的 MIME：规格写 ${artifact.mime}，实现给 ${actual.mime}`,
      );

    for (const path of artifact.implementation) {
      if (!hasFile(path)) problems.push(`产物「${artifact.id}」的实现路径不存在：${path}`);
    }

    for (const requirement of artifact.requirements) {
      if (!requirementIds.includes(requirement))
        problems.push(`产物「${artifact.id}」引用了没有的要求「${requirement}」`);
    }
    if (artifact.requirements.length === 0 && !artifact.requirementsPendingIn)
      problems.push(`产物「${artifact.id}」既没有要求，也没写哪个单元来做`);
    if (artifact.requirementsPendingIn && !unitShape.test(artifact.requirementsPendingIn))
      problems.push(
        `产物「${artifact.id}」写的单元「${artifact.requirementsPendingIn}」不是 U<n> 的形状`,
      );
  }

  for (const requirement of contractFile.requirements) {
    for (const path of requirement.checkedBy) {
      if (!hasFile(path)) {
        problems.push(`要求「${requirement.id}」的强制点不存在：${path}`);
        continue;
      }
      if (!fileText(path).includes(requirement.id))
        problems.push(`要求「${requirement.id}」的强制点没有引用那个编号：${path}`);
    }
    if (requirement.checkedBy.length === 0 && !requirement.pending?.length)
      problems.push(`要求「${requirement.id}」既没有强制点，也没写哪个单元来做`);
    for (const entry of requirement.pending ?? []) {
      if (!unitShape.test(entry.unit))
        problems.push(`要求「${requirement.id}」写的单元「${entry.unit}」不是 U<n> 的形状`);
    }
    if (checkNamingPosition && requirement.checkedBy.length > 0) {
      const executable = requirement.checkedBy.filter((path) => !path.endsWith('.md'));
      const named = executable.some(
        (path) => hasFile(path) && idInNamingPosition(path, fileText(path), requirement.id),
      );
      if (!named) {
        problems.push(`要求「${requirement.id}」没有一处自动化强制点把编号写进命名位置`);
      }
    }
  }
  return problems;
}

export function pendingRequirements(contractFile: ArtifactsContract): string[] {
  const lines: string[] = [];
  for (const requirement of contractFile.requirements) {
    for (const entry of requirement.pending ?? [])
      lines.push(`${requirement.id}：${entry.where} ⇒⇒ ${entry.unit}`);
  }
  for (const artifact of contractFile.artifacts) {
    if (artifact.requirements.length === 0 && artifact.requirementsPendingIn)
      lines.push(`产物「${artifact.id}」还没有要求 ⇒⇒ ${artifact.requirementsPendingIn}`);
  }
  return lines;
}

export function registryGaps(contractFile: ArtifactsContract): string[] {
  const problems: string[] = [];
  for (const artifact of contractFile.artifacts) {
    const spec = EXPORT_FORMAT_SPECS[artifact.id as ExportFormat];
    if (!spec) continue;
    if (spec.extension !== artifact.extension)
      problems.push(
        `产物「${artifact.id}」的后缀：规格写 ${artifact.extension}，注册表给 ${spec.extension}`,
      );
    if (spec.mime !== artifact.mime)
      problems.push(
        `产物「${artifact.id}」的 MIME：规格写 ${artifact.mime}，注册表给 ${spec.mime}`,
      );
  }
  for (const [format, spec] of Object.entries(EXPORT_FORMAT_SPECS))
    if (spec.needsCapture !== format.startsWith('image-'))
      problems.push(`产物「${format}」的捕获声明与产物族不符（图片族应为 true）`);
  return problems;
}

if (ranDirectly(import.meta.url)) {
  const problems = [
    ...artifactGaps(
      EXPORT_ARTIFACT_CONTRACT,
      [...EXPORT_FORMATS],
      readFormatVocabulary(repo).native,
      (id) => {
        const file = exportFile('contract', id as never);
        return {extension: file.extension, mime: file.mime};
      },
      (path) => existsSync(join(repo, path)),
      (path) => readFileSync(join(repo, path), 'utf-8'),
      true,
    ),
    ...registryGaps(EXPORT_ARTIFACT_CONTRACT),
  ];

  if (problems.length > 0) {
    console.error('产物规格对不上：');
    for (const problem of problems) console.error('  ' + problem);
    process.exit(1);
  }

  const pending = pendingRequirements(EXPORT_ARTIFACT_CONTRACT);
  console.log(
    `产物规格对齐：产物 ${EXPORT_ARTIFACT_CONTRACT.artifacts.length} 个 ✓；要求 ${EXPORT_ARTIFACT_CONTRACT.requirements.length} 条 ✓；强制点都在 ✓`,
  );
  if (pending.length > 0) {
    console.log('还没被强制的（每个都写了是哪个单元）：');
    for (const line of pending) console.log('  ' + line);
  }
}
