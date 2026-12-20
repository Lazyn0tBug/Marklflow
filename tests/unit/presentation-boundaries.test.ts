import {readFile} from 'node:fs/promises';
import {describe, expect, it, vi} from 'vitest';
import {createNewDocument} from '@marklflow/engine';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {runRenderSelfCheck, type PreviewRendererPort} from '../../src/application/rendering';

describe('S5 表现层与共享平台原语边界', () => {
  it('runRenderSelfCheck 位于纯渲染编排层并经 PreviewRendererPort 完成双模式自检', async () => {
    const file = 'src/application/rendering/selfCheck.ts';
    const source = await readFile(file, 'utf8');
    expect(checkModuleSource(file, source)).toEqual([]);

    const doc = createNewDocument('自检样本');
    doc.markdown = '# 标题一\n\n## 标题二\n\n正文';
    const render = vi.fn<PreviewRendererPort['render']>(async ({document: d}) => ({
      html: `<article>${d.options.mathMode}</article>`,
      css: '',
      total: 0,
      diagnosticCount: d.options.mathMode === 'mathml' ? 1 : 0,
    }));

    const logs = await runRenderSelfCheck(doc, {render});
    expect(render).toHaveBeenCalledTimes(2);
    expect(logs[0]).toContain(doc.id);
    expect(logs[1]).toBe('大纲标题：2');
    expect(logs[2]).toBe('mathml：生成 25 字符，警告 1 项');
    expect(logs[3]).toBe('svg：生成 22 字符，警告 0 项');
    expect(logs.at(-1)).toContain('不能据此放行1.0');
  });

  it('runRenderSelfCheck 在渲染端口抛错时记录失败原因而不崩溃', async () => {
    const doc = createNewDocument('失败样本');
    const logs = await runRenderSelfCheck(doc, {
      render: async () => {
        throw new Error('render boom');
      },
    });
    expect(logs.at(-1)).toContain('检查失败：Error: render boom');
  });

  it('UI 壳、组件与表现层不得直连 platform/web 或 platform/tauri，只可消费中立 platform 入口', () => {
    for (const file of [
      'src/App.tsx',
      'src/main.tsx',
      'src/components/ErrorBoundary.tsx',
      'src/components/workspace/Sidebar.tsx',
      'src/components/preview/usePreviewPlacement.ts',
      'src/presentation/workbench/usePositionSync.ts',
    ]) {
      expect(
        checkModuleSource(file, "import {reportCapture} from '@/src/platform/web/capture';"),
      ).not.toEqual([]);
      expect(
        checkModuleSource(file, "import {isDesktopRuntime} from '@/src/platform/tauri/runtime';"),
      ).not.toEqual([]);
      expect(
        checkModuleSource(file, "import {reportCapture} from '@/src/platform/capture';"),
      ).toEqual([]);
      expect(
        checkModuleSource(file, "import {observePaneLayout} from '@/src/platform/layout';"),
      ).toEqual([]);
    }
  });

  it('UI 壳、组件与表现层不得绕过共享渲染层直调引擎 renderDocument / paginateDocument / assertArtifact', () => {
    for (const file of [
      'src/App.tsx',
      'src/components/roadmap/RoadmapModal.tsx',
      'src/presentation/workbench/useDocumentDerived.ts',
    ]) {
      expect(
        checkModuleSource(file, "import {renderDocument} from '@marklflow/engine';"),
      ).not.toEqual([]);
      expect(
        checkModuleSource(file, "import {paginateDocument} from '@marklflow/engine';"),
      ).not.toEqual([]);
      expect(
        checkModuleSource(file, "import {assertArtifact} from '@marklflow/engine';"),
      ).not.toEqual([]);
    }
    // 非渲染类引擎门面（如模型/样式工具）仍允许正常引用
    expect(
      checkModuleSource(
        'src/components/preview/ReadingPreview.tsx',
        "import {documentStyle, escapeHtml} from '@marklflow/engine';",
      ),
    ).toEqual([]);
  });
});
