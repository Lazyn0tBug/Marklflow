import {describe, expect, it} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';

describe('S5 表现层与共享平台原语边界', () => {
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
      'src/components/about/AboutDialog.tsx',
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
