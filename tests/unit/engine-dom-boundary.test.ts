import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {installEnginePorts, prepareMath, renderDocument} from '@marklflow/engine';
import {createSharedEnginePorts} from '@/src/platform/enginePorts';
import {checkModuleSource} from '@/scripts/check-module-boundaries';

const root = process.cwd();

function createMockMathJaxRuntime() {
  const baseline = {name: 'TeX', compile: () => {}, number: 0};
  const startup = {
    promise: Promise.resolve(),
    input: [baseline],
    document: {convert: () => {}},
    getInputJax: vi.fn(() => [{name: 'TeX', compile: () => {}, number: 0}]),
    getDocument: vi.fn(() => ({convert: () => {}})),
    makeMethods: vi.fn(),
  };
  const tex2mmlPromise = vi.fn(async (value: string) => '<math><mi>' + value + '</mi></math>');
  return {
    runtime: {startup, tex2mmlPromise, tex2svgPromise: vi.fn()},
    tex2mmlPromise,
  };
}

describe('S6 engine DOM-bound domain narrowing', () => {
  it('keeps mathRender.ts and documentRenderer.ts outside ENGINE_DOM_BOUND without DOM globals', () => {
    const mathRenderPath = 'engine/src/render/mathRender.ts';
    const docRendererPath = 'engine/src/render/documentRenderer.ts';
    const mathRenderSource = readFileSync(resolve(root, mathRenderPath), 'utf8');
    const docRendererSource = readFileSync(resolve(root, docRendererPath), 'utf8');

    expect(checkModuleSource(mathRenderPath, mathRenderSource, root)).toEqual([]);
    expect(checkModuleSource(docRendererPath, docRendererSource, root)).toEqual([]);

    const boundaryScript = readFileSync(
      resolve(root, 'scripts/check-module-boundaries.ts'),
      'utf8',
    );
    expect(boundaryScript).not.toContain("'engine/src/render/mathrender.ts'");
    expect(boundaryScript).not.toContain("'engine/src/render/documentrenderer.ts'");
  });

  it('rejects DOM globals if reintroduced into mathRender.ts or documentRenderer.ts', () => {
    const mathFailures = checkModuleSource(
      'engine/src/render/mathRender.ts',
      'export const leak = () => window.MathJax;',
      root,
    );
    expect(mathFailures.some((item) => item.includes('DOM globals'))).toBe(true);

    const rendererFailures = checkModuleSource(
      'engine/src/render/documentRenderer.ts',
      'export const leak = (root: HTMLElement) => document.createElement("div");',
      root,
    );
    expect(rendererFailures.some((item) => item.includes('DOM globals'))).toBe(true);
  });

  it('prepares math solely via EnginePorts.ensureMathJax() without reading window.MathJax', async () => {
    const {runtime, tex2mmlPromise} = createMockMathJaxRuntime();
    const ensureMathJax = vi.fn(async () => runtime);
    const previousMathJax = window.MathJax;
    delete window.MathJax;
    installEnginePorts({...createSharedEnginePorts(), ensureMathJax});
    try {
      const prepared = await prepareMath([{value: 'x', display: false}], 'mathml');
      expect(ensureMathJax).toHaveBeenCalledTimes(1);
      expect(tex2mmlPromise).toHaveBeenCalledWith('x', {display: false});
      expect(prepared('x', false)).toContain('<math><mi>x</mi></math>');
    } finally {
      window.MathJax = previousMathJax;
      installEnginePorts({
        ...createSharedEnginePorts(),
        ensureMathJax: async () => (globalThis as {MathJax?: unknown}).MathJax,
      });
    }
  });

  it('reports diagnostics through pure data and EnginePorts.dom without document globals', async () => {
    const result = await renderDocument('<svg><use href="#missing-glyph"/></svg>', 'mathml');
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.message).toBe('SVG字形引用缺失或不是自包含引用');
    // **横幅不进 html** ✓：聚合披露住应用面 ✓（2026-12-23 设计 ✓）。
    expect(result.html).not.toContain('mf-diagnostic');
  });
});
