// @vitest-environment node
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {ResourceSet} from '@marklflow/engine';

import {
  ExportService,
  createExportRegistry,
  type ExportFormatPlugin,
  type ExportInput,
  type ExportKernelHost,
} from '@/src/application/exports/exportService';
import {checkModuleSource} from '@/scripts/check-module-boundaries';
import {htmlArtifact} from './export-fixtures';
import {request} from './task-fixtures';

const root = process.cwd();

function createMinimalHost() {
  const saved: {name: string; text: string}[] = [];
  const host: ExportKernelHost = {
    prepare: vi.fn(async (doc) => htmlArtifact('<h1>PREPARED</h1>', doc)),
    selectSave: vi.fn(async (file) => ({
      async save(blob: Blob) {
        saved.push({name: file.name, text: await blob.text()});
        return 'saved' as const;
      },
    })),
  };
  return {host, saved};
}

function makeInput(format: ExportInput['format']): ExportInput {
  return {
    document: request().document,
    format,
    fileName: 'sample',
    mathMode: 'mathml',
    allowRemoteAssets: false,
    resources: new ResourceSet(undefined),
  };
}

describe('E1 export plugin contract and registry kernel', () => {
  it('keeps plugin.ts strictly inside the pure exports application layer', () => {
    const file = 'src/application/exports/plugin.ts';
    const source = readFileSync(resolve(root, file), 'utf8');
    expect(checkModuleSource(file, source, root)).toEqual([]);
  });

  it('rejects empty registries, invalid plugin ids, empty format lists, and duplicate registrations', () => {
    const validPlugin: ExportFormatPlugin = {
      id: 'custom-md',
      formats: ['markdown'],
      inputMode: 'source',
      execute: async (ctx) => ctx.result('completed', 'ok'),
    };

    expect(() => createExportRegistry([])).toThrow('不能为空');
    expect(() => createExportRegistry([{...validPlugin, id: '   '}])).toThrow('有效的 id');
    expect(() => createExportRegistry([{...validPlugin, formats: []}])).toThrow(
      '未声明任何导出产物',
    );
    expect(() =>
      createExportRegistry([validPlugin, {...validPlugin, formats: ['markdown-bundle']}]),
    ).toThrow('id 重复');
    expect(() =>
      createExportRegistry([validPlugin, {...validPlugin, id: 'other-md', formats: ['markdown']}]),
    ).toThrow('重复注册');
  });

  it('runs a custom source plugin without touching prepare while preserving busy and freeze invariants', async () => {
    const {host, saved} = createMinimalHost();
    let release!: () => void;
    const seenAssets: unknown[] = [];

    const sourcePlugin: ExportFormatPlugin = {
      id: 'source-only',
      formats: ['markdown'],
      inputMode: 'source',
      async execute(ctx) {
        seenAssets.push(ctx.frozenAssets);
        expect(ctx.artifact).toBeUndefined();
        await new Promise<void>((resolveWait) => {
          release = resolveWait;
        });
        return await ctx.deliverBytes(new Blob(['PLUGIN:' + ctx.document.markdown]));
      },
    };

    const service = new ExportService(host, createExportRegistry([sourcePlugin]));
    const input = makeInput('markdown');
    const pending = service.run(input);

    expect(service.busy).toBe(true);
    expect(service.supportsFormat('markdown')).toBe(true);
    expect(service.supportsFormat('docx')).toBe(false);
    expect(await service.run(makeInput('markdown'))).toEqual({status: 'busy'});

    release();
    const outcome = await pending;
    expect(outcome).toMatchObject({status: 'completed', documentId: 'A', revision: 1});
    expect(host.prepare).not.toHaveBeenCalled();
    expect(seenAssets[0]).not.toBe(input.resources);
    expect(saved).toEqual([{name: 'sample.md', text: 'PLUGIN:# Test'}]);
    expect(service.busy).toBe(false);
  });

  it('runs a custom prepared-html plugin with mathMode override and domain-specific blocked outcome', async () => {
    const {host} = createMinimalHost();
    const preparedPlugin: ExportFormatPlugin = {
      id: 'custom-prepared',
      formats: ['reading-html'],
      inputMode: 'prepared-html',
      resolveMathMode: () => 'svg',
      async execute(ctx) {
        expect(ctx.artifact?.html).toBe('<h1>PREPARED</h1>');
        expect(ctx.mathMode).toBe('svg');
        return ctx.result('blocked', '插件自定义阻断', undefined, 'export-blocked');
      },
    };

    const service = new ExportService(host, [preparedPlugin]);
    const outcome = await service.run(makeInput('reading-html'));

    expect(host.prepare).toHaveBeenCalledOnce();
    expect(vi.mocked(host.prepare).mock.calls[0]?.[1]).toMatchObject({mathMode: 'svg'});
    expect(host.selectSave).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({
      status: 'blocked',
      category: 'export-blocked',
    });
    expect(outcome.status === 'blocked' && outcome.message).toContain('插件自定义阻断');
  });

  it('throws on unregistered formats before calling prepare or selectSave and releases busy flag', async () => {
    const {host} = createMinimalHost();
    const onlyMarkdown: ExportFormatPlugin = {
      id: 'md-only',
      formats: ['markdown'],
      inputMode: 'source',
      execute: async (ctx) => ctx.result('completed', 'ok'),
    };
    const service = new ExportService(host, [onlyMarkdown]);

    await expect(service.run(makeInput('docx'))).rejects.toThrow('不支持的导出格式');
    expect(host.prepare).not.toHaveBeenCalled();
    expect(host.selectSave).not.toHaveBeenCalled();
    expect(service.busy).toBe(false);
  });
});
