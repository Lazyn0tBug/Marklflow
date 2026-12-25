import {
  FOLLOW_WORKBENCH_EDITOR_THEME_ID,
  sanitizeEditorColorOverrides,
  type EditorThemeDefinition,
  type EditorThemePreference,
  type ResolvedEditorTheme,
} from '../editorTypes';
import type {ResolvedColorScheme} from '../types';
import {DEFAULT_DARK_TOKENS, DEFAULT_LIGHT_TOKENS} from '../palettes/default';

/**
 * 内置编辑区主题注册表与色系表（纯层）。
 *
 * - `default-dark` 与 `default-light` 的基础 5 槽逐值对齐工作台默认深/浅色系表，
 *   确保 `follow-workbench` 模式下与既有视觉基线零漂移；
 * - 全部 6 套内置主题均完整提供画布交互层 + Markdown/代码语法高亮层色值，
 *   且正文 `ink` 与画布 `bg` 均满足 WCAG AA（>= 4.5:1）对比度基线。
 */

export const DEFAULT_DARK_EDITOR_THEME_ID = 'default-dark';
export const DEFAULT_LIGHT_EDITOR_THEME_ID = 'default-light';

export const DEFAULT_DARK_EDITOR_THEME: EditorThemeDefinition = {
  id: DEFAULT_DARK_EDITOR_THEME_ID,
  label: '默认深墨',
  description: '高对比中性暗黑底板与青绿语法点缀',
  colorScheme: 'dark',
  tokens: {
    bg: DEFAULT_DARK_TOKENS.editorBg,
    gutter: DEFAULT_DARK_TOKENS.editorGutter,
    gutterActive: '#d4d4d4',
    ink: DEFAULT_DARK_TOKENS.editorInk,
    muted: DEFAULT_DARK_TOKENS.editorMuted,
    selection: DEFAULT_DARK_TOKENS.editorSelection,
    caret: '#2dd4bf',
    activeLine: '#161616',
    border: '#262626',
    heading: '#5eead4',
    strong: '#fde68a',
    emphasis: '#c4b5fd',
    quote: '#94a3b8',
    link: '#38bdf8',
    url: '#7dd3fc',
    listMarker: '#2dd4bf',
    codeBg: '#171717',
    codeInk: '#86efac',
    math: '#f9a8d4',
    directive: '#fbbf24',
    comment: '#8b98ad',
    keyword: '#d8a6ff',
    string: '#86efac',
    number: '#fbbf24',
    type: '#67e8f9',
    function: '#93c5fd',
    operator: '#5eead4',
    punctuation: '#a3a3a3',
  },
};

export const DEFAULT_LIGHT_EDITOR_THEME: EditorThemeDefinition = {
  id: DEFAULT_LIGHT_EDITOR_THEME_ID,
  label: '默认浅纸',
  description: '清爽纯白写作底板与克制青墨语法层次',
  colorScheme: 'light',
  tokens: {
    bg: DEFAULT_LIGHT_TOKENS.editorBg,
    gutter: DEFAULT_LIGHT_TOKENS.editorGutter,
    gutterActive: '#262626',
    ink: DEFAULT_LIGHT_TOKENS.editorInk,
    muted: DEFAULT_LIGHT_TOKENS.editorMuted,
    selection: DEFAULT_LIGHT_TOKENS.editorSelection,
    caret: '#0d9488',
    activeLine: '#f5f5f5',
    border: '#e5e5e5',
    heading: '#0f766e',
    strong: '#9a3412',
    emphasis: '#6d28d9',
    quote: '#475569',
    link: '#0369a1',
    url: '#0284c7',
    listMarker: '#0d9488',
    codeBg: '#f3f4f6',
    codeInk: '#166534',
    math: '#be185d',
    directive: '#b45309',
    comment: '#64748b',
    keyword: '#9333ea',
    string: '#15803d',
    number: '#b45309',
    type: '#0e7490',
    function: '#1d4ed8',
    operator: '#0f766e',
    punctuation: '#525252',
  },
};

export const OBSIDIAN_NIGHT_EDITOR_THEME: EditorThemeDefinition = {
  id: 'obsidian-night',
  label: '深海夜蓝',
  description: '低眩光冷蓝暗夜底板，适合夜间长文写作',
  colorScheme: 'dark',
  tokens: {
    bg: '#0f172a',
    gutter: '#111c33',
    gutterActive: '#cbd5e1',
    ink: '#e2e8f0',
    muted: '#64748b',
    selection: '#1e3a5f',
    caret: '#38bdf8',
    activeLine: '#16223c',
    border: '#1e293b',
    heading: '#7dd3fc',
    strong: '#fcd34d',
    emphasis: '#c4b5fd',
    quote: '#94a3b8',
    link: '#38bdf8',
    url: '#67e8f9',
    listMarker: '#2dd4bf',
    codeBg: '#17233b',
    codeInk: '#86efac',
    math: '#f472b6',
    directive: '#fbbf24',
    comment: '#64748b',
    keyword: '#c084fc',
    string: '#86efac',
    number: '#fbbf24',
    type: '#67e8f9',
    function: '#60a5fa',
    operator: '#2dd4bf',
    punctuation: '#94a3b8',
  },
};

export const NORD_SLATE_EDITOR_THEME: EditorThemeDefinition = {
  id: 'nord-slate',
  label: '北欧冷灰',
  description: '低饱和灰蓝基调，柔和护眼、代码层次分明',
  colorScheme: 'dark',
  tokens: {
    bg: '#242933',
    gutter: '#2b313d',
    gutterActive: '#d8dee9',
    ink: '#e5e9f0',
    muted: '#7b88a1',
    selection: '#3b465a',
    caret: '#88c0d0',
    activeLine: '#2c3340',
    border: '#363e4d',
    heading: '#88c0d0',
    strong: '#ebcb8b',
    emphasis: '#b48ead',
    quote: '#9aa7bd',
    link: '#81a1c1',
    url: '#8fbcbb',
    listMarker: '#88c0d0',
    codeBg: '#2e3440',
    codeInk: '#a3be8c',
    math: '#d08770',
    directive: '#ebcb8b',
    comment: '#7b88a1',
    keyword: '#81a1c1',
    string: '#a3be8c',
    number: '#b48ead',
    type: '#8fbcbb',
    function: '#88c0d0',
    operator: '#81a1c1',
    punctuation: '#d8dee9',
  },
};

export const PAPER_WARM_EDITOR_THEME: EditorThemeDefinition = {
  id: 'paper-warm',
  label: '米白护眼',
  description: '柔和米白阅读底色，减轻长时间日间写作疲劳',
  colorScheme: 'light',
  tokens: {
    bg: '#fbf8f1',
    gutter: '#f4efe3',
    gutterActive: '#44403c',
    ink: '#292524',
    muted: '#78716c',
    selection: '#e5dcc5',
    caret: '#b45309',
    activeLine: '#f3ede0',
    border: '#e7e0d0',
    heading: '#9a3412',
    strong: '#7c2d12',
    emphasis: '#6b21a8',
    quote: '#57534e',
    link: '#0f766e',
    url: '#0e7490',
    listMarker: '#b45309',
    codeBg: '#f0eadc',
    codeInk: '#166534',
    math: '#9d174d',
    directive: '#b45309',
    comment: '#78716c',
    keyword: '#7e22ce',
    string: '#15803d',
    number: '#b45309',
    type: '#0f766e',
    function: '#1d4ed8',
    operator: '#9a3412',
    punctuation: '#57534e',
  },
};

export const SOLARIZED_LIGHT_EDITOR_THEME: EditorThemeDefinition = {
  id: 'solarized-light',
  label: '日光羊皮',
  description: '经典暖黄低刺眼浅色色板，层次清晰',
  colorScheme: 'light',
  tokens: {
    bg: '#fdf6e3',
    gutter: '#eee8d5',
    gutterActive: '#3b4a4e',
    ink: '#3b4a4e',
    muted: '#7a8a8e',
    selection: '#dfd8c3',
    caret: '#268bd2',
    activeLine: '#f4edd9',
    border: '#e2dbc6',
    heading: '#1a659e',
    strong: '#cb4b16',
    emphasis: '#6c71c4',
    quote: '#586e75',
    link: '#2aa198',
    url: '#268bd2',
    listMarker: '#b58900',
    codeBg: '#eee8d5',
    codeInk: '#4c6b00',
    math: '#d33682',
    directive: '#cb4b16',
    comment: '#7a8a8e',
    keyword: '#859900',
    string: '#2aa198',
    number: '#d33682',
    type: '#b58900',
    function: '#268bd2',
    operator: '#cb4b16',
    punctuation: '#586e75',
  },
};

export const BUILT_IN_EDITOR_THEMES: readonly EditorThemeDefinition[] = Object.freeze([
  DEFAULT_DARK_EDITOR_THEME,
  DEFAULT_LIGHT_EDITOR_THEME,
  OBSIDIAN_NIGHT_EDITOR_THEME,
  NORD_SLATE_EDITOR_THEME,
  PAPER_WARM_EDITOR_THEME,
  SOLARIZED_LIGHT_EDITOR_THEME,
]);

export interface EditorThemeRegistry {
  list(): readonly EditorThemeDefinition[];
  get(themeId: string): EditorThemeDefinition | undefined;
  has(themeId: string): boolean;
  resolve(
    preference: EditorThemePreference,
    workbenchColorScheme: ResolvedColorScheme,
  ): ResolvedEditorTheme;
}

export function createEditorThemeRegistry(
  themes: readonly EditorThemeDefinition[],
): EditorThemeRegistry {
  const byId = new Map<string, EditorThemeDefinition>();
  const ordered: EditorThemeDefinition[] = [];
  for (const theme of themes) {
    const id = theme.id.trim();
    if (!id || id !== theme.id || id === FOLLOW_WORKBENCH_EDITOR_THEME_ID) {
      throw new Error(`invalid editor theme id: ${JSON.stringify(theme.id)}`);
    }
    if (byId.has(id)) {
      throw new Error(`duplicate editor theme id: ${id}`);
    }
    byId.set(id, theme);
    ordered.push(theme);
  }
  const darkFallback = byId.get(DEFAULT_DARK_EDITOR_THEME_ID) ?? ordered[0];
  const lightFallback = byId.get(DEFAULT_LIGHT_EDITOR_THEME_ID) ?? ordered[0];
  if (!darkFallback || !lightFallback) {
    throw new Error('editor theme registry requires at least one theme definition');
  }
  const frozenList = Object.freeze([...ordered]);

  return {
    list: () => frozenList,
    get: (themeId) => byId.get(themeId),
    has: (themeId) => byId.has(themeId),
    resolve(preference, workbenchColorScheme) {
      const followFallback = workbenchColorScheme === 'dark' ? darkFallback : lightFallback;
      const overrides = sanitizeEditorColorOverrides(preference.customOverrides);
      const mergeTokens = (base: EditorThemeDefinition['tokens']) =>
        overrides ? {...base, ...overrides} : base;

      if (preference.themeId === FOLLOW_WORKBENCH_EDITOR_THEME_ID) {
        return {
          preferenceId: FOLLOW_WORKBENCH_EDITOR_THEME_ID,
          themeId: followFallback.id,
          label: followFallback.label,
          colorScheme: followFallback.colorScheme,
          followsWorkbench: true,
          hasCustomOverrides: overrides !== undefined,
          tokens: mergeTokens(followFallback.tokens),
        };
      }
      const explicit = byId.get(preference.themeId);
      if (!explicit) {
        return {
          preferenceId: FOLLOW_WORKBENCH_EDITOR_THEME_ID,
          themeId: followFallback.id,
          label: followFallback.label,
          colorScheme: followFallback.colorScheme,
          followsWorkbench: true,
          hasCustomOverrides: overrides !== undefined,
          tokens: mergeTokens(followFallback.tokens),
        };
      }
      return {
        preferenceId: explicit.id,
        themeId: explicit.id,
        label: explicit.label,
        colorScheme: explicit.colorScheme,
        followsWorkbench: false,
        hasCustomOverrides: overrides !== undefined,
        tokens: mergeTokens(explicit.tokens),
      };
    },
  };
}

export const defaultEditorThemeRegistry: EditorThemeRegistry =
  createEditorThemeRegistry(BUILT_IN_EDITOR_THEMES);

export function resolveEditorTheme(
  preference: EditorThemePreference,
  workbenchColorScheme: ResolvedColorScheme,
  registry: EditorThemeRegistry = defaultEditorThemeRegistry,
): ResolvedEditorTheme {
  return registry.resolve(preference, workbenchColorScheme);
}
