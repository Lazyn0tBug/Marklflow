import {z} from 'zod';
import type {DocumentFontOverrides} from '@marklflow/engine/model';

/**
 * 全应用三域字体管理纯层模型、预设表与防 CSS 注入校验（`docs/specs/editor-theme-and-typography.md` §3）。
 *
 * 三域分层：
 * - `ui`：工作台外壳界面字体与缩放档位（`--mf-ui-font` / `--mf-ui-scale`）；
 * - `editor`：源码编辑区字体、字号与行高（`--mf-editor-font` / `--mf-editor-font-size` = `--mf-code-size` / `--mf-editor-line-height`）；
 * - `document`：文档呈现默认字体槽映射（`sans` / `serif` / `mono`）与新建文档默认字号/行高。
 *
 * 纯层：不引 React、不碰 DOM、不引平台层。
 */

export const UI_FONT_SCALES = ['compact', 'default', 'comfortable'] as const;
export type UiFontScale = (typeof UI_FONT_SCALES)[number];

export const UI_FONT_SCALE_FACTORS: Readonly<Record<UiFontScale, number>> = {
  compact: 0.9375,
  default: 1,
  comfortable: 1.0625,
};

export const DOCUMENT_FONT_SLOTS = ['sans', 'serif', 'mono'] as const;
export type DocumentFontSlot = (typeof DOCUMENT_FONT_SLOTS)[number];

export const CUSTOM_FONT_PRESET_ID = 'custom';
export const CUSTOM_FONT_FAMILY_MAX_LEN = 64;
export const FONT_PRESET_ID_MAX_LEN = 64;
export const FONT_PRESET_ID_PATTERN = /^[a-z0-9-]+$/;

/**
 * 自定义字体家族名安全白名单：
 * 仅允许 Unicode 字母、数字、空格、连字符、下划线与点号；
 * 拒绝任何引号、分号、花括号、括号、反斜杠、换行或 CSS 函数片段，彻底阻断 CSS 注入。
 */
export const SAFE_CUSTOM_FONT_FAMILY_RE = /^[\p{L}\p{N} ._-]+$/u;

export const EDITOR_FONT_SIZE_MIN = 12;
export const EDITOR_FONT_SIZE_MAX = 24;
export const DEFAULT_EDITOR_FONT_SIZE = 14;

export const EDITOR_LINE_HEIGHT_MIN = 1.3;
export const EDITOR_LINE_HEIGHT_MAX = 2.2;
export const DEFAULT_EDITOR_LINE_HEIGHT = 1.65;

export const DOCUMENT_FONT_SIZE_MIN = 12;
export const DOCUMENT_FONT_SIZE_MAX = 24;
export const DEFAULT_DOCUMENT_FONT_SIZE = 15;

export const DOCUMENT_LINE_HEIGHT_MIN = 1.3;
export const DOCUMENT_LINE_HEIGHT_MAX = 2.2;
export const DEFAULT_DOCUMENT_LINE_HEIGHT = 1.75;

export interface FontPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly stack: string;
  readonly generic: 'sans-serif' | 'serif' | 'monospace';
}

export interface FontSelection {
  readonly presetId: string;
  readonly customFamily?: string | undefined;
}

export interface UiTypographyPreferences {
  readonly font: FontSelection;
  readonly scale: UiFontScale;
}

export interface EditorTypographyPreferences {
  readonly font: FontSelection;
  readonly fontSize: number;
  readonly lineHeight: number;
}

export interface DocumentTypographyPreferences {
  readonly defaultFamily: DocumentFontSlot;
  readonly sans: FontSelection;
  readonly serif: FontSelection;
  readonly mono: FontSelection;
  readonly defaultFontSize: number;
  readonly defaultLineHeight: number;
}

export interface TypographyPreferences {
  readonly ui: UiTypographyPreferences;
  readonly editor: EditorTypographyPreferences;
  readonly document: DocumentTypographyPreferences;
}

const CJK_SANS_FALLBACK = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";
const CJK_SERIF_FALLBACK = "'Noto Serif CJK SC', 'Songti SC', 'SimSun', Georgia, serif";
const CJK_MONO_FALLBACK = "'PingFang SC', 'Microsoft YaHei', monospace";

export const UI_FONT_PRESETS: readonly FontPreset[] = Object.freeze([
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans（默认）',
    description: '现代几何西文搭配跨平台清晰中文回退',
    stack: `'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, ${CJK_SANS_FALLBACK}`,
    generic: 'sans-serif',
  },
  {
    id: 'system-ui',
    label: '系统默认无衬线',
    description: '贴合当前操作系统原生界面观感',
    stack: `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, ${CJK_SANS_FALLBACK}`,
    generic: 'sans-serif',
  },
  {
    id: 'cjk-clean',
    label: '中文屏显清晰栈',
    description: '优先使用苹方 / 微软雅黑 / 思源黑体',
    stack: `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif`,
    generic: 'sans-serif',
  },
]);

export const EDITOR_FONT_PRESETS: readonly FontPreset[] = Object.freeze([
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono（默认）',
    description: '清晰高辨识度编程等宽字体',
    stack: `'JetBrains Mono', ui-monospace, 'Cascadia Code', Consolas, ${CJK_MONO_FALLBACK}`,
    generic: 'monospace',
  },
  {
    id: 'cascadia-code',
    label: 'Cascadia / Consolas',
    description: 'Windows 现代终端与经典等宽字体栈',
    stack: `'Cascadia Code', 'Cascadia Mono', Consolas, 'SF Mono', ${CJK_MONO_FALLBACK}`,
    generic: 'monospace',
  },
  {
    id: 'system-mono',
    label: '系统等宽',
    description: '直接调用操作系统默认等宽字体',
    stack: `ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, ${CJK_MONO_FALLBACK}`,
    generic: 'monospace',
  },
  {
    id: 'writing-sans',
    label: '无衬线写作模式',
    description: '偏自然阅读节奏的无衬线长文写作字体',
    stack: `'Inter', system-ui, -apple-system, ${CJK_SANS_FALLBACK}`,
    generic: 'sans-serif',
  },
  {
    id: 'writing-serif',
    label: '衬线沉浸写作模式',
    description: '纸书气质的宋体 / 思源宋体写作字体',
    stack: `'Georgia', ${CJK_SERIF_FALLBACK}`,
    generic: 'serif',
  },
]);

export const DOCUMENT_SANS_PRESETS: readonly FontPreset[] = Object.freeze([
  {
    id: 'doc-sans-default',
    label: '现代无衬线（默认）',
    description: '系统无衬线 + 微软雅黑 / 苹方',
    stack: `system-ui, 'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', sans-serif`,
    generic: 'sans-serif',
  },
  {
    id: 'doc-sans-noto',
    label: '思源黑体 / 屏显黑体',
    description: '适合技术文档与屏幕演示稿',
    stack: `'Noto Sans CJK SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif`,
    generic: 'sans-serif',
  },
]);

export const DOCUMENT_SERIF_PRESETS: readonly FontPreset[] = Object.freeze([
  {
    id: 'doc-serif-default',
    label: '思源宋体 / 宋体（默认）',
    description: '经典出版物与学术论文排版衬线体',
    stack: `'Noto Serif CJK SC', 'Songti SC', SimSun, Georgia, serif`,
    generic: 'serif',
  },
  {
    id: 'doc-serif-editorial',
    label: '书刊楷宋混排',
    description: '适合散文、报告与阅读感更强的长文',
    stack: `Georgia, 'Source Han Serif SC', 'Noto Serif CJK SC', 'STSong', serif`,
    generic: 'serif',
  },
]);

export const DOCUMENT_MONO_PRESETS: readonly FontPreset[] = Object.freeze([
  {
    id: 'doc-mono-default',
    label: 'Consolas / Cascadia（默认）',
    description: '与预览和导出高度兼容的经典等宽栈',
    stack: `Consolas, 'Cascadia Code', 'JetBrains Mono', 'Microsoft YaHei', monospace`,
    generic: 'monospace',
  },
  {
    id: 'doc-mono-jetbrains',
    label: 'JetBrains Mono',
    description: '现代紧凑等宽代码字体',
    stack: `'JetBrains Mono', 'Cascadia Code', Consolas, 'PingFang SC', monospace`,
    generic: 'monospace',
  },
]);

export const DEFAULT_TYPOGRAPHY_PREFERENCES: TypographyPreferences = {
  ui: {
    font: {presetId: 'plus-jakarta'},
    scale: 'default',
  },
  editor: {
    font: {presetId: 'jetbrains-mono'},
    fontSize: DEFAULT_EDITOR_FONT_SIZE,
    lineHeight: DEFAULT_EDITOR_LINE_HEIGHT,
  },
  document: {
    defaultFamily: 'sans',
    sans: {presetId: 'doc-sans-default'},
    serif: {presetId: 'doc-serif-default'},
    mono: {presetId: 'doc-mono-default'},
    defaultFontSize: DEFAULT_DOCUMENT_FONT_SIZE,
    defaultLineHeight: DEFAULT_DOCUMENT_LINE_HEIGHT,
  },
};

/** 校验用户输入的单个系统字体家族名是否安全无 CSS 注入风险。 */
export function isSafeCustomFontFamily(input: string): boolean {
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > CUSTOM_FONT_FAMILY_MAX_LEN) return false;
  if (/[\r\n\t]/.test(trimmed)) return false;
  return SAFE_CUSTOM_FONT_FAMILY_RE.test(trimmed);
}

/** 规范化自定义字体名：合法返回 trim 后结果，非法返回 `undefined`。 */
export function sanitizeCustomFontFamily(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  return isSafeCustomFontFamily(trimmed) ? trimmed : undefined;
}

/** 将单个 `FontSelection` 解析为安全的 CSS `font-family` 字体栈。 */
export function resolveFontStack(
  selection: FontSelection,
  presets: readonly FontPreset[],
  fallbackGeneric: 'sans-serif' | 'serif' | 'monospace',
): string {
  const fallbackPreset = presets[0];
  if (selection.presetId === CUSTOM_FONT_PRESET_ID) {
    const safeCustom = sanitizeCustomFontFamily(selection.customFamily);
    if (safeCustom) {
      const cjkFallback =
        fallbackGeneric === 'serif'
          ? CJK_SERIF_FALLBACK
          : fallbackGeneric === 'monospace'
            ? CJK_MONO_FALLBACK
            : CJK_SANS_FALLBACK;
      return `"${safeCustom}", ${cjkFallback}`;
    }
  }
  const matched = presets.find((item) => item.id === selection.presetId);
  return matched?.stack ?? fallbackPreset?.stack ?? fallbackGeneric;
}

/** 从 `FontSelection` 提取结构化首选字体名（供预览与导出层使用）。 */
export function resolvePrimaryFontName(
  selection: FontSelection,
  presets: readonly FontPreset[],
): string | undefined {
  if (selection.presetId === CUSTOM_FONT_PRESET_ID) {
    return sanitizeCustomFontFamily(selection.customFamily);
  }
  const matched = presets.find((item) => item.id === selection.presetId) ?? presets[0];
  if (!matched) return undefined;
  const first = matched.stack
    .split(',')[0]
    ?.trim()
    .replace(/^['"]|['"]$/g, '');
  return first || undefined;
}

const fontSelectionSchema = z
  .object({
    presetId: z.string().min(1).max(FONT_PRESET_ID_MAX_LEN).regex(FONT_PRESET_ID_PATTERN),
    customFamily: z
      .string()
      .max(CUSTOM_FONT_FAMILY_MAX_LEN)
      .refine(isSafeCustomFontFamily, 'invalid custom font family')
      .optional(),
  })
  .strict();

export const typographyPreferencesSchema = z
  .object({
    ui: z
      .object({
        font: fontSelectionSchema,
        scale: z.enum(UI_FONT_SCALES),
      })
      .strict(),
    editor: z
      .object({
        font: fontSelectionSchema,
        fontSize: z.number().finite().min(EDITOR_FONT_SIZE_MIN).max(EDITOR_FONT_SIZE_MAX),
        lineHeight: z.number().finite().min(EDITOR_LINE_HEIGHT_MIN).max(EDITOR_LINE_HEIGHT_MAX),
      })
      .strict(),
    document: z
      .object({
        defaultFamily: z.enum(DOCUMENT_FONT_SLOTS),
        sans: fontSelectionSchema,
        serif: fontSelectionSchema,
        mono: fontSelectionSchema,
        defaultFontSize: z
          .number()
          .finite()
          .min(DOCUMENT_FONT_SIZE_MIN)
          .max(DOCUMENT_FONT_SIZE_MAX),
        defaultLineHeight: z
          .number()
          .finite()
          .min(DOCUMENT_LINE_HEIGHT_MIN)
          .max(DOCUMENT_LINE_HEIGHT_MAX),
      })
      .strict(),
  })
  .strict();

function normalizeFontSelection(
  input: unknown,
  presets: readonly FontPreset[],
  fallback: FontSelection,
): FontSelection {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fallback;
  const record = input as Record<string, unknown>;
  const rawPreset = typeof record.presetId === 'string' ? record.presetId.trim() : '';
  const safeCustom = sanitizeCustomFontFamily(record.customFamily);
  if (rawPreset === CUSTOM_FONT_PRESET_ID) {
    return safeCustom ? {presetId: CUSTOM_FONT_PRESET_ID, customFamily: safeCustom} : fallback;
  }
  const known = presets.some((item) => item.id === rawPreset);
  if (!known) return fallback;
  return safeCustom ? {presetId: rawPreset, customFamily: safeCustom} : {presetId: rawPreset};
}

function normalizeBoundedNumber(
  input: unknown,
  min: number,
  max: number,
  fallback: number,
  precision = 2,
): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < min || input > max) {
    return fallback;
  }
  const factor = 10 ** precision;
  return Math.round(input * factor) / factor;
}

/** 逐字段容错解析 `TypographyPreferences`：单字段损坏仅回退该字段，不牵连其余有效偏好。 */
export function normalizeTypographyPreferences(input: unknown): TypographyPreferences {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return DEFAULT_TYPOGRAPHY_PREFERENCES;
  }
  const root = input as Record<string, unknown>;
  const uiRaw =
    root.ui && typeof root.ui === 'object' && !Array.isArray(root.ui)
      ? (root.ui as Record<string, unknown>)
      : {};
  const editorRaw =
    root.editor && typeof root.editor === 'object' && !Array.isArray(root.editor)
      ? (root.editor as Record<string, unknown>)
      : {};
  const docRaw =
    root.document && typeof root.document === 'object' && !Array.isArray(root.document)
      ? (root.document as Record<string, unknown>)
      : {};

  const scaleParsed = z.enum(UI_FONT_SCALES).safeParse(uiRaw.scale);
  const defaultFamilyParsed = z.enum(DOCUMENT_FONT_SLOTS).safeParse(docRaw.defaultFamily);

  return {
    ui: {
      font: normalizeFontSelection(
        uiRaw.font,
        UI_FONT_PRESETS,
        DEFAULT_TYPOGRAPHY_PREFERENCES.ui.font,
      ),
      scale: scaleParsed.success ? scaleParsed.data : DEFAULT_TYPOGRAPHY_PREFERENCES.ui.scale,
    },
    editor: {
      font: normalizeFontSelection(
        editorRaw.font,
        EDITOR_FONT_PRESETS,
        DEFAULT_TYPOGRAPHY_PREFERENCES.editor.font,
      ),
      fontSize: normalizeBoundedNumber(
        editorRaw.fontSize,
        EDITOR_FONT_SIZE_MIN,
        EDITOR_FONT_SIZE_MAX,
        DEFAULT_TYPOGRAPHY_PREFERENCES.editor.fontSize,
        0,
      ),
      lineHeight: normalizeBoundedNumber(
        editorRaw.lineHeight,
        EDITOR_LINE_HEIGHT_MIN,
        EDITOR_LINE_HEIGHT_MAX,
        DEFAULT_TYPOGRAPHY_PREFERENCES.editor.lineHeight,
        2,
      ),
    },
    document: {
      defaultFamily: defaultFamilyParsed.success
        ? defaultFamilyParsed.data
        : DEFAULT_TYPOGRAPHY_PREFERENCES.document.defaultFamily,
      sans: normalizeFontSelection(
        docRaw.sans,
        DOCUMENT_SANS_PRESETS,
        DEFAULT_TYPOGRAPHY_PREFERENCES.document.sans,
      ),
      serif: normalizeFontSelection(
        docRaw.serif,
        DOCUMENT_SERIF_PRESETS,
        DEFAULT_TYPOGRAPHY_PREFERENCES.document.serif,
      ),
      mono: normalizeFontSelection(
        docRaw.mono,
        DOCUMENT_MONO_PRESETS,
        DEFAULT_TYPOGRAPHY_PREFERENCES.document.mono,
      ),
      defaultFontSize: normalizeBoundedNumber(
        docRaw.defaultFontSize,
        DOCUMENT_FONT_SIZE_MIN,
        DOCUMENT_FONT_SIZE_MAX,
        DEFAULT_TYPOGRAPHY_PREFERENCES.document.defaultFontSize,
        0,
      ),
      defaultLineHeight: normalizeBoundedNumber(
        docRaw.defaultLineHeight,
        DOCUMENT_LINE_HEIGHT_MIN,
        DOCUMENT_LINE_HEIGHT_MAX,
        DEFAULT_TYPOGRAPHY_PREFERENCES.document.defaultLineHeight,
        2,
      ),
    },
  };
}

/** 将三域字体偏好映射为根元素 CSS 自定义属性（同时同步 `--mf-code-size` 守住 `1ch` 间距契约）。 */
export function resolveTypographyCssVars(
  typography: TypographyPreferences,
): Readonly<Record<string, string>> {
  const normalized = normalizeTypographyPreferences(typography);
  const editorSizeRem = `${normalized.editor.fontSize / 16}rem`;
  const uiScale = UI_FONT_SCALE_FACTORS[normalized.ui.scale];
  return {
    '--mf-ui-font': resolveFontStack(normalized.ui.font, UI_FONT_PRESETS, 'sans-serif'),
    '--mf-ui-scale': String(uiScale),
    '--mf-editor-font': resolveFontStack(normalized.editor.font, EDITOR_FONT_PRESETS, 'monospace'),
    '--mf-editor-font-size': editorSizeRem,
    '--mf-code-size': editorSizeRem,
    '--mf-editor-line-height': String(normalized.editor.lineHeight),
    '--mf-doc-sans-font': resolveFontStack(
      normalized.document.sans,
      DOCUMENT_SANS_PRESETS,
      'sans-serif',
    ),
    '--mf-doc-serif-font': resolveFontStack(
      normalized.document.serif,
      DOCUMENT_SERIF_PRESETS,
      'serif',
    ),
    '--mf-doc-mono-font': resolveFontStack(
      normalized.document.mono,
      DOCUMENT_MONO_PRESETS,
      'monospace',
    ),
  };
}

/** 将应用级文档字体偏好解析为引擎导出阶段使用的结构化字体栈与首选字体名。 */
export function toDocumentFontOverrides(typography: TypographyPreferences): DocumentFontOverrides {
  const normalized = normalizeTypographyPreferences(typography);
  const sans = resolveFontStack(normalized.document.sans, DOCUMENT_SANS_PRESETS, 'sans-serif');
  const serif = resolveFontStack(normalized.document.serif, DOCUMENT_SERIF_PRESETS, 'serif');
  const mono = resolveFontStack(normalized.document.mono, DOCUMENT_MONO_PRESETS, 'monospace');
  return {
    sans,
    serif,
    mono,
    primarySans: resolvePrimaryFontName(normalized.document.sans, DOCUMENT_SANS_PRESETS),
    primarySerif: resolvePrimaryFontName(normalized.document.serif, DOCUMENT_SERIF_PRESETS),
    primaryMono: resolvePrimaryFontName(normalized.document.mono, DOCUMENT_MONO_PRESETS),
  };
}

/** 构造编辑区排版的稳定键值（用于触发编辑器测量重算与大纲光学对齐刷新）。 */
export function typographyRevisionKey(typography: TypographyPreferences): string {
  return JSON.stringify(typography);
}
