import {afterEach, describe, expect, it, vi} from 'vitest';
import {createDiagramRenderContext, renderDocument} from '@marklflow/engine';
import {getHostDiagramAdapters, setHostDiagramAdapters} from '@/src/platform/diagrams';
import {
  createNativeDiagramAdapters,
  formatNativeDiagramDiagnostic,
  injectPlantUmlSkinparams,
  installNativeDiagramAdapters,
  type NativeDiagramInvoker,
} from '@/src/platform/tauri/diagrams';

afterEach(() => {
  setHostDiagramAdapters([]);
});

describe('桌面受控本机图形适配器（Phase 3）', () => {
  it('injectPlantUmlSkinparams 正确处理裸片段与已有 @start... 声明', () => {
    const skinparams = ['skinparam backgroundColor #111827', 'skinparam defaultFontColor #f8fafc'];

    const wrapped = injectPlantUmlSkinparams('Alice -> Bob: Hi', skinparams);
    expect(wrapped).toBe(
      '@startuml\nskinparam backgroundColor #111827\nskinparam defaultFontColor #f8fafc\nAlice -> Bob: Hi\n@enduml',
    );

    const existing = injectPlantUmlSkinparams(
      '@startuml AuthFlow\nUser -> API: login\n@enduml',
      skinparams,
    );
    expect(existing).toBe(
      '@startuml AuthFlow\nskinparam backgroundColor #111827\nskinparam defaultFontColor #f8fafc\nUser -> API: login\n@enduml',
    );

    const mindmap = injectPlantUmlSkinparams(
      '@startmindmap\n* Root\n** Child\n@endmindmap',
      skinparams,
    );
    expect(mindmap).toContain('@startmindmap\nskinparam backgroundColor #111827');
    expect(mindmap).toContain('** Child');
  });

  it('默认禁用或未配置时不注册任何本机图形适配器', async () => {
    const invoker = vi.fn<NativeDiagramInvoker>();
    expect(
      createNativeDiagramAdapters({enabled: false, plantuml: true, graphviz: true}, invoker),
    ).toEqual([]);

    const installed = await installNativeDiagramAdapters(
      async () => ({nativeDiagrams: {enabled: false, plantuml: false, graphviz: false}}),
      invoker,
    );
    expect(installed).toBe(false);
    expect(getHostDiagramAdapters()).toHaveLength(0);
    expect(invoker).not.toHaveBeenCalled();
  });

  it('按开关分别装配 PlantUML 与 Graphviz 适配器并正确格式化诊断码', async () => {
    const invoker = vi.fn<NativeDiagramInvoker>(async (engine) => {
      if (engine === 'plantuml') {
        return {ok: false, reason: 'timeout', detail: 'timed out after 10000 ms'};
      }
      return {
        ok: true,
        svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
      };
    });

    const adapters = createNativeDiagramAdapters(
      {enabled: true, plantuml: true, graphviz: true},
      invoker,
    );
    expect(adapters.map((a) => a.id)).toEqual(['plantuml', 'graphviz']);

    const ctx = createDiagramRenderContext('dark');
    await expect(adapters[0]!.render('Alice -> Bob', ctx)).rejects.toThrow(/渲染超时/);
    expect(invoker).toHaveBeenCalledWith('plantuml', expect.stringContaining('skinparam '));

    const svg = await adapters[1]!.render('digraph { a -> b }', ctx);
    expect(svg).toContain('<svg');
    expect(formatNativeDiagramDiagnostic('plantuml', 'source-too-large', undefined)).toContain(
      '256 KiB',
    );
    expect(formatNativeDiagramDiagnostic('graphviz', 'output-too-large', undefined)).toContain(
      '4 MiB',
    );
  });

  it('取消信号触发时立即中止且不调用原生执行器', async () => {
    const invoker = vi.fn<NativeDiagramInvoker>();
    const [plantuml] = createNativeDiagramAdapters(
      {enabled: true, plantuml: true, graphviz: false},
      invoker,
    );
    const controller = new AbortController();
    controller.abort();
    const ctx = createDiagramRenderContext('default', {signal: controller.signal});
    await expect(plantuml!.render('A -> B', ctx)).rejects.toThrow();
    expect(invoker).not.toHaveBeenCalled();
  });

  it('renderDocument 统一对本机 PlantUML/Graphviz SVG 执行安全净化与深色对比度自适应，并在失败时保留原码降级', async () => {
    const invoker = vi.fn<NativeDiagramInvoker>(async (engine, source) => {
      if (engine === 'plantuml' && source.includes('BROKEN')) {
        return {ok: false, reason: 'exec-failed', detail: 'syntax error on line 2'};
      }
      return {
        ok: true,
        svg:
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40">' +
          '<script>alert(1)</script>' +
          '<text x="10" y="20" fill="#111111">DarkLabel</text>' +
          '</svg>',
      };
    });

    const ok = await installNativeDiagramAdapters(
      async () => ({nativeDiagrams: {enabled: true, plantuml: true, graphviz: true}}),
      invoker,
    );
    expect(ok).toBe(true);

    const markdown = [
      '```plantuml',
      'Alice -> Bob: Hello',
      '```',
      '',
      '```dot',
      'digraph G { a -> b }',
      '```',
      '',
      '```puml',
      'BROKEN_SYNTAX',
      '```',
    ].join('\n');

    const artifact = await renderDocument(markdown, 'mathml', undefined, {
      diagramTheme: 'dark',
    });

    // 1. 两个成功图形均被渲染为 SVG，且恶意的 <script> 被 sanitizeDocumentHtml 彻底剥离。
    expect(artifact.html).not.toContain('<script');
    expect(artifact.html).not.toContain('alert(1)');
    expect(artifact.html).toContain('mf-diagram-dark');
    expect(artifact.html).toContain('DarkLabel');
    // 2. 深色模式下原始极暗文字 fill="#111111" 被 adaptDarkDiagramSvgContrast 自动抬升。
    expect(artifact.html).not.toContain('fill="#111111"');
    // 3. 失败图形不阻断整篇文档，保留原码并记录结构化诊断。
    expect(artifact.html).toContain('BROKEN_SYNTAX');
    expect(artifact.diagnostics.some((d) => d.message.includes('syntax error on line 2'))).toBe(
      true,
    );
    expect(invoker).toHaveBeenCalledTimes(3);
  });
});
