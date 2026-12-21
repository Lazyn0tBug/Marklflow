import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {FileText} from 'lucide-react';
import {ResourceSet, createNewDocument} from '@marklflow/engine';

import {ExportModal} from '@/src/components/export/ExportModal';
import {
  BUILT_IN_EXPORT_UI_PLUGINS,
  findExportUiPlugin,
  type ExportUiPlugin,
} from '@/src/components/export/plugins/builtInUiPlugins';
import {BUILT_IN_EXPORT_DESCRIPTORS} from '@/src/application/exports/plugins/descriptors';
import type {ExportPluginDescriptor} from '@/src/application/exports/exportDialog';
import {checkModuleSource} from '@/scripts/check-module-boundaries';

const root = process.cwd();

describe('E4 export modal UI plugin slots and host shell decoupling', () => {
  it('registers a built-in UI plugin for every built-in export card descriptor', () => {
    expect(BUILT_IN_EXPORT_UI_PLUGINS.map((plugin) => plugin.cardId)).toEqual(
      BUILT_IN_EXPORT_DESCRIPTORS.map((descriptor) => descriptor.cardId),
    );
    for (const descriptor of BUILT_IN_EXPORT_DESCRIPTORS) {
      const uiPlugin = findExportUiPlugin(descriptor.cardId);
      expect(uiPlugin, `missing UI plugin for card ${descriptor.cardId}`).toBeDefined();
      expect(uiPlugin?.icon).toBeDefined();
    }
  });

  it('keeps ExportModal host shell compliant with format-agnostic boundary guardrails', () => {
    const source = readFileSync(resolve(root, 'src/components/export/ExportModal.tsx'), 'utf8');
    expect(checkModuleSource('src/components/export/ExportModal.tsx', source, root)).toEqual([]);
    expect(source).not.toContain('groupDocxIssues');
    expect(source).not.toContain('TARGET_CARD_ICONS');
    expect(source).not.toContain('targetOptions');
    expect(source).not.toContain('export-docx-consent');
  });

  it('renders custom descriptor and UI option slot plugins without modifying ExportModal', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    document.body.append(host);
    const reactRoot = createRoot(host);
    const doc = createNewDocument('PluginSlot');

    const customDescriptor: ExportPluginDescriptor = {
      id: 'custom-slot',
      cardId: 'html',
      targets: ['html'],
      formats: ['editable-html'],
      card: () => ({
        id: 'html',
        short: '扩展格式',
        full: '自定义扩展格式',
        badge: '插件',
      }),
      fullTitle: () => '自定义扩展格式详情',
      description: () => '通过插件槽位挂载的说明文案',
      product: () => '一个自定义插件产物',
      resolveFormat: () => 'editable-html',
    };
    const customUiPlugin: ExportUiPlugin = {
      cardId: 'html',
      icon: FileText,
      OptionsPanel: () =>
        createElement('div', {'data-custom-export-slot': 'true'}, '来自外部插件槽位的专属选项控件'),
    };

    try {
      await act(async () => {
        reactRoot.render(
          createElement(ExportModal, {
            isOpen: true,
            onClose: () => {},
            document: doc,
            mathMode: 'svg',
            resources: new ResourceSet(undefined),
            descriptors: [customDescriptor],
            uiPlugins: [customUiPlugin],
          }),
        );
      });

      const cards = [
        ...document.body.querySelectorAll<HTMLElement>('#export-overlay [role="radio"]'),
      ];
      expect(cards).toHaveLength(1);
      expect(cards[0]?.textContent).toContain('扩展格式');
      expect(cards[0]?.getAttribute('aria-label')).toBe('自定义扩展格式（插件）');

      const detail = document.body.querySelector<HTMLElement>('[data-export-target-detail]');
      expect(detail?.textContent).toContain('自定义扩展格式详情');
      expect(detail?.textContent).toContain('通过插件槽位挂载的说明文案');
      expect(detail?.textContent).toContain('一个自定义插件产物');
      expect(document.body.querySelector('[data-custom-export-slot="true"]')?.textContent).toBe(
        '来自外部插件槽位的专属选项控件',
      );
    } finally {
      await act(async () => {
        reactRoot.unmount();
      });
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});
