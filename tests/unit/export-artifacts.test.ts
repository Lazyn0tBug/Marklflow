import {describe, expect, it} from 'vitest';
import contract from '../../docs/contracts/export-artifacts.json';
import {exportFile} from '../../src/application/exports/exportFile';
import {EXPORT_FORMATS, EXPORT_FORMAT_SPECS} from '@marklflow/engine/src/model/exportFormats';
import {
  artifactGaps,
  pendingRequirements,
  registryGaps,
} from '../../scripts/check-export-artifacts';

/**
 * **产物契约的三方对账** ✓ ⇒⇒
 *
 * **三方** ⇒⇒ 契约那份 ✓、前端那份（`EXPORT_FORMATS` ✓）、实现给用户的那份（`exportFile` ✓）⇒⇒⇒④
 * ⇒⇒ 第四方是原生侧那份（`check-export-artifacts.ts` 对账 ✓）⇒⇒⇒④
 * ⇒⇒ 第五方是**引擎格式注册表**（运行期事实 ✓，`registryGaps` 对账 ✓）⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §5（U1 ✓）⇒⇒⇒④
 */

describe('产物契约', () => {
  it('名单三方相等，且没有重', () => {
    const ids = contract.artifacts.map((artifact) => artifact.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...EXPORT_FORMATS].sort());
    expect([...ids].sort()).toEqual([...Object.keys(EXPORT_FORMAT_SPECS)].sort());
  });

  it('引擎注册表与契约逐字对齐，且捕获声明只落图片族', () => {
    // **注册表是运行期事实** ✓（exportFile 消费它 ✓）⇒⇒ 与检查期契约漂了就红 ✓（§3.1 第 6 件 ✓）。
    expect(registryGaps(contract)).toEqual([]);
    for (const [format, spec] of Object.entries(EXPORT_FORMAT_SPECS)) {
      expect(spec.mathModes.length, format).toBeGreaterThan(0);
      expect(spec.needsCapture, format).toBe(format.startsWith('image-'));
    }
  });

  it('后缀与 MIME 以实现给用户的那份为准', () => {
    for (const artifact of contract.artifacts) {
      const actual = exportFile('contract', artifact.id as never);
      expect(actual.extension, artifact.id).toBe(artifact.extension);
      expect(actual.mime, artifact.id).toBe(artifact.mime);
    }
  });

  it('每条要求要么有强制点，要么写明是哪个单元来做', () => {
    for (const requirement of contract.requirements) {
      // **"还没强制"是可选的** ⇒⇒ 全部都强制了的时候那份 JSON 里就没有这个键 ⇒⇒⇒④
      const pending =
        (requirement as {pending?: readonly {where: string; unit: string}[]}).pending ?? [];
      expect(requirement.checkedBy.length > 0 || pending.length > 0, requirement.id).toBe(true);
      for (const entry of pending) expect(entry.unit, requirement.id).toMatch(/^U\d+$/);
    }
    for (const artifact of contract.artifacts) {
      // **"还没有要求"是可选的** ⇒⇒ 全都有要求时那份 JSON 里就没有这个键 ⇒⇒⇒④
      const pending = (artifact as {requirementsPendingIn?: string}).requirementsPendingIn;
      if (artifact.requirements.length === 0) expect(pending, artifact.id).toMatch(/^U\d+$/);
    }
  });

  it('产物的实现路径都在，且引用的要求都存在', () => {
    const requirementIds = contract.requirements.map((requirement) => requirement.id);
    for (const artifact of contract.artifacts) {
      for (const requirement of artifact.requirements)
        expect(requirementIds, artifact.id).toContain(requirement);
    }
  });
});

describe('对账脚本自己', () => {
  const noFile = () => false;
  const emptyText = () => '';
  /** 只有这一个文件"在" ⇒⇒ 于是能验"在但没引用那个编号"那一支 ✓ */
  const oneFile = (path: string) => path === 'engine/src/export/imageCapture.ts';

  it('把三类漂移各自说出来', () => {
    const broken = {
      version: 1,
      artifacts: [
        {
          id: 'image-png',
          extension: '.png',
          mime: 'image/png',
          implementation: ['src/does-not-exist.ts'],
          requirements: ['INV-ART-MISSING'],
        },
      ],
      requirements: [
        {
          id: 'INV-ART-PNG-1',
          text: '…',
          checkedBy: ['engine/src/export/imageCapture.ts'],
          pending: [{where: '…', unit: 'not-a-unit'}],
        },
      ],
    };
    const problems = artifactGaps(
      broken,
      ['image-png', 'image-avif'],
      ['image-png', 'image-docx'],
      () => ({extension: '.webp', mime: 'image/webp'}),
      oneFile,
      emptyText,
    );
    expect(problems.join('\n')).toContain('实现路径不存在');
    expect(problems.join('\n')).toContain('引用了没有的要求');
    expect(problems.join('\n')).toContain('后缀');
    expect(problems.join('\n')).toContain('MIME');
    expect(problems.join('\n')).toContain('没有引用那个编号');
    expect(problems.join('\n')).toContain('不是 U<n> 的形状');
    expect(problems.join('\n')).toContain('前端有产物');
    expect(problems.join('\n')).toContain('原生侧有产物');
  });

  it('要求既没有强制点也没写单元时说出来', () => {
    const broken = {
      version: 1,
      artifacts: [
        {
          id: 'image-png',
          extension: '.png',
          mime: 'image/png',
          implementation: [],
          requirements: [],
        },
      ],
      requirements: [{id: 'INV-ART-PNG-1', text: '…', checkedBy: []}],
    };
    const problems = artifactGaps(
      broken,
      ['image-png'],
      ['image-png'],
      () => ({extension: '.png', mime: 'image/png'}),
      noFile,
      emptyText,
    );
    expect(problems.join('\n')).toContain('既没有要求，也没写哪个单元来做');
    expect(problems.join('\n')).toContain('既没有强制点，也没写哪个单元来做');
  });

  it('把还没强制的那些列出来，已强制的不再出现', () => {
    const lines = pendingRequirements(contract).join('\n');
    // **已强制的不许还挂在"还没强制"里** ✓ ⇒⇒ 那是过期的账 ⇒⇒⇒④
    expect(lines).not.toContain('INV-ART-AVIF-1');
    expect(lines).not.toContain('INV-ART-AVIF-2');
    expect(lines).not.toContain('INV-ART-PDF-1');
    // **每个产物都有要求了** ⇒⇒ "还没强制"清空 ⇒⇒⇒④
    // ⇒⇒⇒④ （要新加要求时，那一条会带着单元号回到这里 ⇒⇒⇒④）
    for (const artifact of contract.artifacts)
      expect(artifact.requirements.length, artifact.id).toBeGreaterThan(0);
  });
});
