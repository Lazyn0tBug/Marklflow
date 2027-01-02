import {z} from 'zod';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  EDITOR_HEX_COLOR_RE,
  EDITOR_THEME_ID_MAX_LEN,
  EDITOR_THEME_ID_PATTERN,
  EDITOR_THEME_TOKEN_KEYS,
  sanitizeEditorColorOverrides,
  type EditorThemePreference,
} from '@/src/application/theme/editorTypes';
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_MODES,
  type ThemePreference,
} from '@/src/application/theme/types';
import {
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  normalizeTypographyPreferences,
  typographyPreferencesSchema,
  type FontSelection,
  type TypographyPreferences,
} from '@/src/application/theme/typography';

/**
 * **用户偏好持久化纯契约与编解码** ✓ ⇒⇒
 *
 * **模型**：工作台全部跨文档偏好（软换行、正文最大宽度、同步滚动、双栏分栏比例、工作界面主题、
 * 编辑区主题、三域字体配置）的校验规则、缺省值、单键收敛编解码、旧键只读兼容迁移与
 * `PreferencesPort` 端口契约全部收口在此纯层；Web 端 `localStorage` 与桌面原生偏好存储
 * 只负责底层键值存取 ✓。
 * **边界**：纯层，不引 React、不碰 DOM、不访问 `localStorage` ✓。
 */

export type ContentMaxWidth = number | 'full';

export const DEFAULT_SOFT_WRAP = true;
export const DEFAULT_CONTENT_MAX_WIDTH: ContentMaxWidth = 1024;
export const CONTENT_MAX_WIDTH_MIN = 320;
export const CONTENT_MAX_WIDTH_MAX = 4096;
export const DEFAULT_SYNC_SCROLL = true;
export const DEFAULT_SPLIT_RATIO = 0.5;
export const SPLIT_RATIO_MIN = 0.15;
export const SPLIT_RATIO_MAX = 0.85;
export const PREFERENCE_RAW_MAX_LEN = 256;
export const WORKBENCH_PREFERENCES_RAW_MAX_LEN = 4096;
export const LEGACY_SPLIT_RAW_MAX_LEN = 32;
export const THEME_ID_PATTERN = /^[a-z0-9-]+$/;
export const THEME_ID_MAX_LEN = 64;

export {DEFAULT_EDITOR_THEME_PREFERENCE, DEFAULT_THEME_PREFERENCE, DEFAULT_TYPOGRAPHY_PREFERENCES};
export type {EditorThemePreference, ThemePreference, TypographyPreferences};

/** **全屏界面保留度** ✓：全屏时主工具栏与状态栏是否保留 ✓（默认都不保留 = 只留盘 ✓ 2027-01-02 ✓）。 */
export interface FullscreenChrome {
  readonly topBar: boolean;
  readonly statusBar: boolean;
}

export const DEFAULT_FULLSCREEN_CHROME: FullscreenChrome = {topBar: false, statusBar: false};

export interface WorkbenchPreferencesSnapshot {
  readonly version: 1;
  readonly softWrap: boolean;
  readonly contentMaxWidth: ContentMaxWidth;
  readonly syncScroll: boolean;
  readonly fullscreenChrome: FullscreenChrome;
  readonly splitRatio: number;
  readonly theme: ThemePreference;
  readonly editorTheme: EditorThemePreference;
  readonly typography: TypographyPreferences;
}

export interface LegacyPreferenceRawInputs {
  readonly softWrap?: string | null;
  readonly split?: string | null;
  readonly legacySplit?: string | null;
  readonly theme?: string | null;
}

export const DEFAULT_WORKBENCH_PREFERENCES: WorkbenchPreferencesSnapshot = {
  version: 1,
  softWrap: DEFAULT_SOFT_WRAP,
  contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
  syncScroll: DEFAULT_SYNC_SCROLL,
  fullscreenChrome: DEFAULT_FULLSCREEN_CHROME,
  splitRatio: DEFAULT_SPLIT_RATIO,
  theme: DEFAULT_THEME_PREFERENCE,
  editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
  typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
};

export const contentMaxWidthSchema = z.union([
  z.literal('full'),
  z.number().finite().min(CONTENT_MAX_WIDTH_MIN).max(CONTENT_MAX_WIDTH_MAX),
]);

const splitRatioSchema = z.number().finite().min(SPLIT_RATIO_MIN).max(SPLIT_RATIO_MAX);

const themeValueSchema = z
  .object({
    mode: z.enum(THEME_MODES),
    themeId: z.string().min(1).max(THEME_ID_MAX_LEN).regex(THEME_ID_PATTERN),
  })
  .strict();

const editorThemeTokenKeySchema = z.enum(
  EDITOR_THEME_TOKEN_KEYS as unknown as [string, ...string[]],
);

const editorColorOverridesSchema = z.partialRecord(
  editorThemeTokenKeySchema,
  z.string().regex(EDITOR_HEX_COLOR_RE),
);

const editorThemeValueSchema = z
  .object({
    themeId: z.string().min(1).max(EDITOR_THEME_ID_MAX_LEN).regex(EDITOR_THEME_ID_PATTERN),
    customOverrides: editorColorOverridesSchema.optional(),
  })
  .strict();

function cloneEditorThemePreference(pref: EditorThemePreference): EditorThemePreference {
  const overrides = sanitizeEditorColorOverrides(pref.customOverrides);
  return overrides
    ? {themeId: pref.themeId, customOverrides: {...overrides}}
    : {themeId: pref.themeId};
}

function normalizeEditorThemePreference(input: unknown): EditorThemePreference {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return DEFAULT_EDITOR_THEME_PREFERENCE;
  }
  const record = input as Record<string, unknown>;
  const themeIdParsed = z
    .string()
    .min(1)
    .max(EDITOR_THEME_ID_MAX_LEN)
    .regex(EDITOR_THEME_ID_PATTERN)
    .safeParse(record.themeId);
  const themeId = themeIdParsed.success
    ? themeIdParsed.data
    : DEFAULT_EDITOR_THEME_PREFERENCE.themeId;
  const overrides = sanitizeEditorColorOverrides(record.customOverrides);
  return overrides ? {themeId, customOverrides: overrides} : {themeId};
}

export const softWrapPreferenceSchema = z
  .object({
    version: z.literal(1),
    softWrap: z.boolean(),
  })
  .strict();

export const splitPreferenceSchema = z
  .object({
    version: z.literal(1),
    ratio: splitRatioSchema,
  })
  .strict();

export const themePreferenceSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(THEME_MODES),
    themeId: z.string().min(1).max(THEME_ID_MAX_LEN).regex(THEME_ID_PATTERN),
  })
  .strict();

export const fullscreenChromeValueSchema = z
  .object({
    topBar: z.boolean(),
    statusBar: z.boolean(),
  })
  .strict();

export const workbenchPreferencesSchema = z
  .object({
    version: z.literal(1),
    softWrap: z.boolean(),
    contentMaxWidth: contentMaxWidthSchema,
    syncScroll: z.boolean(),
    fullscreenChrome: fullscreenChromeValueSchema,
    splitRatio: splitRatioSchema,
    theme: themeValueSchema,
    editorTheme: editorThemeValueSchema,
    typography: typographyPreferencesSchema,
  })
  .strict();

function cloneFontSelection(selection: FontSelection): FontSelection {
  return selection.customFamily !== undefined
    ? {presetId: selection.presetId, customFamily: selection.customFamily}
    : {presetId: selection.presetId};
}

function cloneTypographyPreferences(typography: TypographyPreferences): TypographyPreferences {
  return {
    ui: {
      font: cloneFontSelection(typography.ui.font),
      scale: typography.ui.scale,
    },
    editor: {
      font: cloneFontSelection(typography.editor.font),
      fontSize: typography.editor.fontSize,
      lineHeight: typography.editor.lineHeight,
    },
    document: {
      defaultFamily: typography.document.defaultFamily,
      sans: cloneFontSelection(typography.document.sans),
      serif: cloneFontSelection(typography.document.serif),
      mono: cloneFontSelection(typography.document.mono),
      defaultFontSize: typography.document.defaultFontSize,
      defaultLineHeight: typography.document.defaultLineHeight,
    },
  };
}

export function parseSoftWrapPreference(raw: string | null): boolean {
  if (!raw || raw.length > PREFERENCE_RAW_MAX_LEN) return DEFAULT_SOFT_WRAP;
  try {
    const parsed = softWrapPreferenceSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.softWrap : DEFAULT_SOFT_WRAP;
  } catch {
    return DEFAULT_SOFT_WRAP;
  }
}

export function serializeSoftWrapPreference(softWrap: boolean): string {
  const value = softWrapPreferenceSchema.parse({version: 1, softWrap});
  return JSON.stringify(value);
}

/**
 * 解析工作界面主题偏好：仅接受受界 v1 结构；缺失、超长或损坏时回落默认深色主题。
 */
export function parseThemePreference(raw: string | null): ThemePreference {
  if (!raw || raw.length > PREFERENCE_RAW_MAX_LEN) return DEFAULT_THEME_PREFERENCE;
  try {
    const parsed = themePreferenceSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return DEFAULT_THEME_PREFERENCE;
    return {mode: parsed.data.mode, themeId: parsed.data.themeId};
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function serializeThemePreference(theme: ThemePreference): string {
  const value = themePreferenceSchema.parse({
    version: 1,
    mode: theme.mode,
    themeId: theme.themeId,
  });
  return JSON.stringify(value);
}

/**
 * 解析分栏比例：优先读取受界 v1 结构；未写入时只读兼容同源旧键 `markflow_split_ratio`（不静默改写）。
 */
export function parseSplitPreference(raw: string | null, legacyRaw: string | null = null): number {
  if (raw !== null) {
    if (raw.length > PREFERENCE_RAW_MAX_LEN) return DEFAULT_SPLIT_RATIO;
    try {
      const parsed = splitPreferenceSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data.ratio : DEFAULT_SPLIT_RATIO;
    } catch {
      return DEFAULT_SPLIT_RATIO;
    }
  }
  if (!legacyRaw || legacyRaw.length > LEGACY_SPLIT_RAW_MAX_LEN || !/^0\.\d+$/.test(legacyRaw)) {
    return DEFAULT_SPLIT_RATIO;
  }
  const ratio = Number(legacyRaw);
  return ratio >= SPLIT_RATIO_MIN && ratio <= SPLIT_RATIO_MAX ? ratio : DEFAULT_SPLIT_RATIO;
}

export function serializeSplitPreference(ratio: number): string {
  const value = splitPreferenceSchema.parse({version: 1, ratio});
  return JSON.stringify(value);
}

/**
 * 解析统一工作台偏好快照：
 * - `raw === null` 时按优先级只读迁移既有分散旧键（不改写旧键）；
 * - `raw !== null` 时逐字段受界解析，旧 v1 缺少 `editorTheme` / `typography` 时平滑补齐缺省值，
 *   单字段损坏仅回退该字段缺省值，不牵连其余有效偏好。
 */
export function parseWorkbenchPreferences(
  raw: string | null,
  legacy?: LegacyPreferenceRawInputs,
): WorkbenchPreferencesSnapshot {
  if (raw === null) {
    return {
      version: 1,
      softWrap: parseSoftWrapPreference(legacy?.softWrap ?? null),
      contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
      syncScroll: DEFAULT_SYNC_SCROLL,
      fullscreenChrome: {...DEFAULT_FULLSCREEN_CHROME},
      splitRatio: parseSplitPreference(legacy?.split ?? null, legacy?.legacySplit ?? null),
      theme: parseThemePreference(legacy?.theme ?? null),
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: cloneTypographyPreferences(DEFAULT_TYPOGRAPHY_PREFERENCES),
    };
  }
  if (!raw || raw.length > WORKBENCH_PREFERENCES_RAW_MAX_LEN) return DEFAULT_WORKBENCH_PREFERENCES;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_WORKBENCH_PREFERENCES;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return DEFAULT_WORKBENCH_PREFERENCES;
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) return DEFAULT_WORKBENCH_PREFERENCES;

  const softWrap = z.boolean().safeParse(record.softWrap);
  const contentMaxWidth = contentMaxWidthSchema.safeParse(record.contentMaxWidth);
  const syncScroll = z.boolean().safeParse(record.syncScroll);
  const fullscreenChrome = fullscreenChromeValueSchema.safeParse(record.fullscreenChrome);
  const splitRatio = splitRatioSchema.safeParse(record.splitRatio);
  const theme = themeValueSchema.safeParse(record.theme);
  const editorTheme = normalizeEditorThemePreference(record.editorTheme);
  const typography = normalizeTypographyPreferences(record.typography);

  return {
    version: 1,
    softWrap: softWrap.success ? softWrap.data : DEFAULT_SOFT_WRAP,
    contentMaxWidth: contentMaxWidth.success ? contentMaxWidth.data : DEFAULT_CONTENT_MAX_WIDTH,
    syncScroll: syncScroll.success ? syncScroll.data : DEFAULT_SYNC_SCROLL,
    fullscreenChrome: fullscreenChrome.success
      ? fullscreenChrome.data
      : {...DEFAULT_FULLSCREEN_CHROME},
    splitRatio: splitRatio.success ? splitRatio.data : DEFAULT_SPLIT_RATIO,
    theme: theme.success
      ? {mode: theme.data.mode, themeId: theme.data.themeId}
      : DEFAULT_THEME_PREFERENCE,
    editorTheme,
    typography,
  };
}

export function serializeWorkbenchPreferences(snapshot: WorkbenchPreferencesSnapshot): string {
  const value = workbenchPreferencesSchema.parse({
    version: snapshot.version,
    softWrap: snapshot.softWrap,
    contentMaxWidth: snapshot.contentMaxWidth,
    syncScroll: snapshot.syncScroll,
    fullscreenChrome: {...snapshot.fullscreenChrome},
    splitRatio: snapshot.splitRatio,
    theme: {
      mode: snapshot.theme.mode,
      themeId: snapshot.theme.themeId,
    },
    editorTheme: cloneEditorThemePreference(snapshot.editorTheme),
    typography: cloneTypographyPreferences(snapshot.typography),
  });
  return JSON.stringify(value);
}

/** 分栏偏好窄端口（供 `ResizablePanes` 等布局组件消费，无需感知编辑器偏好）。 */
export interface SplitPreferencePort {
  readSplitRatio(): number;
  writeSplitRatio(ratio: number): void;
}

/** 工作界面主题偏好窄端口。 */
export interface ThemePreferencePort {
  readTheme(): ThemePreference;
  writeTheme(theme: ThemePreference): void;
}

/** 编辑区主题偏好窄端口。 */
export interface EditorThemePreferencePort {
  readEditorTheme(): EditorThemePreference;
  writeEditorTheme(editorTheme: EditorThemePreference): void;
}

/** 三域字体偏好窄端口。 */
export interface TypographyPreferencePort {
  readTypography(): TypographyPreferences;
  writeTypography(typography: TypographyPreferences): void;
}

/** 工作台持久化用户偏好端口（软换行 + 内容最大宽度 + 同步滚动 + 分栏比例 + 界面主题 + 编辑区主题 + 字体）。 */
export interface PreferencesPort
  extends
    SplitPreferencePort,
    ThemePreferencePort,
    EditorThemePreferencePort,
    TypographyPreferencePort {
  readAll(): WorkbenchPreferencesSnapshot;
  readSoftWrap(): boolean;
  writeSoftWrap(softWrap: boolean): void;
  readContentMaxWidth(): ContentMaxWidth;
  writeContentMaxWidth(width: ContentMaxWidth): void;
  readSyncScroll(): boolean;
  writeSyncScroll(syncScroll: boolean): void;
  readFullscreenChrome(): FullscreenChrome;
  writeFullscreenChrome(fullscreenChrome: FullscreenChrome): void;
}

/** 纯内存用户偏好桩：用于单测或无持久化环境，写入时遵守同样边界校验。 */
export function createMemoryPreferencesPort(
  initial?: Partial<Omit<WorkbenchPreferencesSnapshot, 'version'>>,
): PreferencesPort {
  let snapshot: WorkbenchPreferencesSnapshot = workbenchPreferencesSchema.parse({
    version: 1,
    softWrap: initial?.softWrap ?? DEFAULT_SOFT_WRAP,
    contentMaxWidth: initial?.contentMaxWidth ?? DEFAULT_CONTENT_MAX_WIDTH,
    syncScroll: initial?.syncScroll ?? DEFAULT_SYNC_SCROLL,
    fullscreenChrome: initial?.fullscreenChrome
      ? {...initial.fullscreenChrome}
      : {...DEFAULT_FULLSCREEN_CHROME},
    splitRatio: initial?.splitRatio ?? DEFAULT_SPLIT_RATIO,
    theme: initial?.theme
      ? {mode: initial.theme.mode, themeId: initial.theme.themeId}
      : DEFAULT_THEME_PREFERENCE,
    editorTheme: initial?.editorTheme
      ? cloneEditorThemePreference(initial.editorTheme)
      : DEFAULT_EDITOR_THEME_PREFERENCE,
    typography: initial?.typography
      ? cloneTypographyPreferences(initial.typography)
      : cloneTypographyPreferences(DEFAULT_TYPOGRAPHY_PREFERENCES),
  });

  const update = (patch: Partial<Omit<WorkbenchPreferencesSnapshot, 'version'>>) => {
    snapshot = workbenchPreferencesSchema.parse({
      ...snapshot,
      ...patch,
      version: 1,
      theme: patch.theme ? {mode: patch.theme.mode, themeId: patch.theme.themeId} : snapshot.theme,
      fullscreenChrome: patch.fullscreenChrome
        ? {...patch.fullscreenChrome}
        : {...snapshot.fullscreenChrome},
      editorTheme: patch.editorTheme
        ? cloneEditorThemePreference(patch.editorTheme)
        : cloneEditorThemePreference(snapshot.editorTheme),
      typography: patch.typography
        ? cloneTypographyPreferences(patch.typography)
        : cloneTypographyPreferences(snapshot.typography),
    });
  };

  return {
    readAll: () => ({
      ...snapshot,
      theme: {...snapshot.theme},
      fullscreenChrome: {...snapshot.fullscreenChrome},
      editorTheme: cloneEditorThemePreference(snapshot.editorTheme),
      typography: cloneTypographyPreferences(snapshot.typography),
    }),
    readSoftWrap: () => snapshot.softWrap,
    writeSoftWrap: (softWrap) => update({softWrap}),
    readContentMaxWidth: () => snapshot.contentMaxWidth,
    writeContentMaxWidth: (contentMaxWidth) => update({contentMaxWidth}),
    readSyncScroll: () => snapshot.syncScroll,
    writeSyncScroll: (syncScroll) => update({syncScroll}),
    readFullscreenChrome: () => ({...snapshot.fullscreenChrome}),
    writeFullscreenChrome: (fullscreenChrome) => update({fullscreenChrome}),
    readSplitRatio: () => snapshot.splitRatio,
    writeSplitRatio: (splitRatio) => update({splitRatio}),
    readTheme: () => ({...snapshot.theme}),
    writeTheme: (theme) => update({theme}),
    readEditorTheme: () => cloneEditorThemePreference(snapshot.editorTheme),
    writeEditorTheme: (editorTheme) => update({editorTheme}),
    readTypography: () => cloneTypographyPreferences(snapshot.typography),
    writeTypography: (typography) => update({typography}),
  };
}
