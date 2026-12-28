import {describe, expect, it} from 'vitest';
import {
  CODE_PALETTE_CSS_VARS,
  CODE_PALETTE_LIST,
  CODE_PALETTES,
  createNewDocument,
  DOCUMENT_CSS,
  documentStyle,
  generateExportHtml,
  highlightCode,
  normalizeCodeLanguage,
  parseMarkdownDocument,
  prepareExportContent,
  resolveCodePalette,
  sanitizeDocumentHtml,
} from '@marklflow/engine';
import {
  CODE_THEME_IDS,
  DEFAULT_CODE_THEME,
  DEFAULT_THEME,
  normalizeCodeTheme,
  themeSchema,
} from '@marklflow/engine/model';

/**
 * 轻量纯 JS 词法高亮与代码块独立色系表验收单测（§8H P3）。
 */

function stripHtmlAndUnescape(html: string): string {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el.textContent ?? '';
}

function hexLuminance(hex: string): number {
  const raw = hex.slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const srgb = Number.parseInt(raw.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

describe('轻量纯 JS 代码语法高亮器（§8H P3）', () => {
  it('覆盖主流语言别名归一化，未知语言返回 null 并平滑退回纯转义文本', () => {
    expect(normalizeCodeLanguage('ts')).toBe('typescript');
    expect(normalizeCodeLanguage('TSX')).toBe('tsx');
    expect(normalizeCodeLanguage('py')).toBe('python');
    expect(normalizeCodeLanguage('rs')).toBe('rust');
    expect(normalizeCodeLanguage('c++')).toBe('cpp');
    expect(normalizeCodeLanguage('bash')).toBe('shell');
    expect(normalizeCodeLanguage('postgresql')).toBe('sql');
    expect(normalizeCodeLanguage('html')).toBe('markup');
    expect(normalizeCodeLanguage('yml')).toBe('yaml');
    expect(normalizeCodeLanguage('toml')).toBe('toml');
    expect(normalizeCodeLanguage('md')).toBe('markdown');
    expect(normalizeCodeLanguage('unknown-lang')).toBeNull();
    expect(normalizeCodeLanguage('')).toBeNull();

    const raw = 'a < b && c > "d"';
    expect(highlightCode(raw, 'unknown-lang')).toBe('a &lt; b &amp;&amp; c &gt; &quot;d&quot;');
  });

  it('多语言分词准确产出 mf-tok-* 节点，且逐字符无损还原原文', () => {
    const samples: Array<{lang: string; code: string; expectedTokens: string[]}> = [
      {
        lang: 'typescript',
        code: '// 注释\nexport async function run(x: number): Promise<string> {\n  return `v=${x}`;\n}',
        expectedTokens: [
          'mf-tok-comment',
          'mf-tok-keyword',
          'mf-tok-function',
          'mf-tok-type',
          'mf-tok-string',
        ],
      },
      {
        lang: 'python',
        code: '@dataclass\ndef greet(name: str) -> None:\n    # hi\n    return """hello"""',
        expectedTokens: [
          'mf-tok-attribute',
          'mf-tok-keyword',
          'mf-tok-function',
          'mf-tok-type',
          'mf-tok-comment',
          'mf-tok-string',
        ],
      },
      {
        lang: 'rust',
        code: "#[derive(Debug)]\npub fn first<'a>(xs: &'a [u32]) -> Option<u32> { xs.first().copied() }",
        expectedTokens: [
          'mf-tok-attribute',
          'mf-tok-keyword',
          'mf-tok-variable',
          'mf-tok-type',
          'mf-tok-function',
        ],
      },
      {
        lang: 'json',
        code: '{"name": "Marklflow", "count": 42, "ok": true}',
        expectedTokens: ['mf-tok-attribute', 'mf-tok-string', 'mf-tok-number'],
      },
      {
        lang: 'sql',
        code: '-- 查询\nSELECT id, name FROM docs WHERE active = TRUE LIMIT 10;',
        expectedTokens: ['mf-tok-comment', 'mf-tok-keyword', 'mf-tok-number'],
      },
      {
        lang: 'bash',
        code: '#!/usr/bin/env bash\necho --color "$HOME/app" # note',
        expectedTokens: ['mf-tok-comment', 'mf-tok-type', 'mf-tok-attribute', 'mf-tok-string'],
      },
      {
        lang: 'html',
        code: '<!-- c --><div class="box" data-id="1">&amp;</div>',
        expectedTokens: [
          'mf-tok-comment',
          'mf-tok-type',
          'mf-tok-attribute',
          'mf-tok-string',
          'mf-tok-number',
        ],
      },
      {
        lang: 'css',
        code: '@media screen { .card { --gap: 12px; color: #0d9488; } }',
        expectedTokens: [
          'mf-tok-keyword',
          'mf-tok-type',
          'mf-tok-variable',
          'mf-tok-number',
          'mf-tok-attribute',
        ],
      },
      {
        lang: 'yaml',
        code: '---\nname: "demo"\nretries: 3 # count\nenabled: true',
        expectedTokens: [
          'mf-tok-keyword',
          'mf-tok-attribute',
          'mf-tok-string',
          'mf-tok-number',
          'mf-tok-comment',
        ],
      },
      {
        lang: 'toml',
        code: '[package]\nname = "marklflow"\nversion = 1',
        expectedTokens: ['mf-tok-keyword', 'mf-tok-attribute', 'mf-tok-string', 'mf-tok-number'],
      },
      {
        lang: 'markdown',
        code: '# Title\n> quote\nUse `code` and **bold** with [link](https://example.com)',
        expectedTokens: [
          'mf-tok-keyword',
          'mf-tok-comment',
          'mf-tok-string',
          'mf-tok-type',
          'mf-tok-function',
          'mf-tok-variable',
        ],
      },
    ];

    for (const sample of samples) {
      const highlighted = highlightCode(sample.code, sample.lang);
      for (const tok of sample.expectedTokens) {
        expect(highlighted, `${sample.lang} should emit ${tok}`).toContain(`class="${tok}"`);
      }
      // 还原纯文本必须与原始源码逐字符一致
      expect(stripHtmlAndUnescape(highlighted), `${sample.lang} lossless text`).toBe(sample.code);
    }

    // 回归：运算符后紧接 SQL `--` 行注释时不得吞掉首个 `-`
    const sqlTightComment = highlightCode('SELECT a+--comment\nFROM t;', 'sql');
    expect(sqlTightComment).toContain('<span class="mf-tok-operator">+</span>');
    expect(sqlTightComment).toContain('<span class="mf-tok-comment">--comment</span>');
    expect(stripHtmlAndUnescape(sqlTightComment)).toBe('SELECT a+--comment\nFROM t;');
  });

  it('严格转义 XSS / HTML 载荷，并通过既有 sanitizeDocumentHtml 白名单无剥离', () => {
    const payload = '<img src=x onerror="alert(1)"><script>alert("xss")</script>';
    const highlighted = highlightCode(payload, 'html');
    expect(highlighted).not.toContain('<script>');
    expect(highlighted).not.toContain('<img ');
    expect(stripHtmlAndUnescape(highlighted)).toBe(payload);

    const wrapped = `<pre class="mf-code"><code class="language-html">${highlighted}</code></pre>`;
    const sanitized = sanitizeDocumentHtml(wrapped);
    expect(sanitized.match(/class="mf-tok-[a-z]+"/g)).toEqual(
      wrapped.match(/class="mf-tok-[a-z]+"/g),
    );
    expect(stripHtmlAndUnescape(sanitized)).toBe(payload);
    expect(sanitized).not.toContain('<script>');
    expect(sanitized).not.toContain('<img ');

    // 经完整 parseMarkdownDocument 管线后，高亮 span 全部保留且零作者 HTML 诊断
    const parsed = parseMarkdownDocument('```ts\nconst x = "<script>1</script>";\n```');
    expect(parsed.diagnostics).toHaveLength(0);
    expect(parsed.html).toContain('<span class="mf-tok-keyword">const</span>');
    expect(parsed.html).toContain(
      '<span class="mf-tok-string">"&lt;script&gt;1&lt;/script&gt;"</span>',
    );
    expect(parsed.html).not.toContain('data-mf-author-html');
  });
});

describe('代码块独立色系表与导出一致性（§8H P3）', () => {
  it('全部代码块色系均使用标准 #rrggbb 十六进制并满足明暗基线', () => {
    expect(CODE_PALETTE_LIST.map((p) => p.id)).toEqual([...CODE_THEME_IDS]);
    for (const palette of CODE_PALETTE_LIST) {
      for (const value of Object.values(palette.tokens)) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
        expect(value).not.toContain('oklch(');
      }
    }
    expect(hexLuminance(CODE_PALETTES['light-clean'].tokens.bg)).toBeGreaterThan(0.85);
    expect(hexLuminance(CODE_PALETTES['light-clean'].tokens.ink)).toBeLessThan(0.15);
    expect(hexLuminance(CODE_PALETTES['dark-card'].tokens.bg)).toBeLessThan(0.05);
    expect(hexLuminance(CODE_PALETTES['dark-card'].tokens.ink)).toBeGreaterThan(0.7);
  });

  it('themeSchema 兼容缺省 codeTheme 并校验合法枚举，归一化安全回落 light-clean', () => {
    const {codeTheme: _omitted, ...legacyWithoutCodeTheme} = DEFAULT_THEME;
    expect(_omitted).toBe('light-clean');
    const parsedLegacy = themeSchema.safeParse(legacyWithoutCodeTheme);
    expect(parsedLegacy.success).toBe(true);
    if (parsedLegacy.success) expect(parsedLegacy.data.codeTheme).toBe('light-clean');
    expect(themeSchema.safeParse({...DEFAULT_THEME, codeTheme: 'light-clean'}).success).toBe(true);
    expect(themeSchema.safeParse({...DEFAULT_THEME, codeTheme: 'dark-card'}).success).toBe(true);
    expect(themeSchema.safeParse({...DEFAULT_THEME, codeTheme: 'dracula'}).success).toBe(false);

    expect(normalizeCodeTheme(undefined)).toBe(DEFAULT_CODE_THEME);
    expect(normalizeCodeTheme('invalid')).toBe('light-clean');
    expect(resolveCodePalette(undefined).id).toBe('light-clean');
    expect(resolveCodePalette('dark-card').id).toBe('dark-card');
  });

  it('document.css 消费每一项 --mf-code-* 变量且兜底值与 light-clean 逐项一致', () => {
    const light = CODE_PALETTES['light-clean'].tokens;
    for (const [key, cssVar] of Object.entries(CODE_PALETTE_CSS_VARS) as Array<
      [keyof typeof light, string]
    >) {
      expect(DOCUMENT_CSS, `DOCUMENT_CSS should reference ${cssVar}`).toContain(`var(${cssVar}`);
      if (key !== 'bg' && key !== 'ink') {
        expect(DOCUMENT_CSS, `DOCUMENT_CSS fallback for ${cssVar}`).toContain(light[key]);
      }
    }
  });

  it('浅色纸面与深色代码卡片自由组合，并随单文件 HTML 导出保持一致', async () => {
    const doc = createNewDocument('代码卡片导出');
    doc.theme = {...doc.theme, paperTheme: 'warm-paper', codeTheme: 'dark-card'};
    doc.markdown = '# 代码示例\n\n```ts\nconst answer: number = 42;\n```\n';

    const style = documentStyle(doc.theme);
    expect(style['--mf-paper']).toBe('#fbf7ee');
    expect(style['--mf-code-bg']).toBe(CODE_PALETTES['dark-card'].tokens.bg);
    expect(style['--mf-code-keyword']).toBe(CODE_PALETTES['dark-card'].tokens.keyword);

    const html = await generateExportHtml(await prepareExportContent(doc));
    expect(html).toContain('--mf-paper:#fbf7ee');
    expect(html).toContain(`--mf-code-bg:${CODE_PALETTES['dark-card'].tokens.bg}`);
    expect(html).toContain('<span class="mf-tok-keyword">const</span>');
    expect(html).toContain('<span class="mf-tok-number">42</span>');
    expect(html).not.toContain('oklch(');
  });
});
