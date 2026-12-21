import {z} from 'zod';
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_MODES,
  type ThemePreference,
} from '@/src/application/theme/types';

/**
 * **用户偏好持久化纯契约与编解码** ✓ ⇒⇒
 *
 * **模型**：软换行、双栏分栏比例与工作界面主题偏好的校验规则、缺省值、旧格式只读兼容解析与
 * `PreferencesPort` 端口契约全部收口在此纯层；Web 端 `localStorage` 与未来原生偏好存储只负责底层键值存取 ✓。
 * **边界**：纯层，不引 React、不碰 DOM、不访问 `localStorage` ✓。
 */

export const DEFAULT_SOFT_WRAP = true;
export const DEFAULT_SPLIT_RATIO = 0.5;
export const SPLIT_RATIO_MIN = 0.15;
export const SPLIT_RATIO_MAX = 0.85;
export const PREFERENCE_RAW_MAX_LEN = 256;
export const LEGACY_SPLIT_RAW_MAX_LEN = 32;
export const THEME_ID_PATTERN = /^[a-z0-9-]+$/;
export const THEME_ID_MAX_LEN = 64;

export {DEFAULT_THEME_PREFERENCE};
export type {ThemePreference};

export const softWrapPreferenceSchema = z
  .object({
    version: z.literal(1),
    softWrap: z.boolean(),
  })
  .strict();

export const splitPreferenceSchema = z
  .object({
    version: z.literal(1),
    ratio: z.number().min(SPLIT_RATIO_MIN).max(SPLIT_RATIO_MAX),
  })
  .strict();

export const themePreferenceSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(THEME_MODES),
    themeId: z.string().min(1).max(THEME_ID_MAX_LEN).regex(THEME_ID_PATTERN),
  })
  .strict();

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

/** 分栏偏好窄端口（供 `ResizablePanes` 等布局组件消费，无需感知编辑器偏好）。 */
export interface SplitPreferencePort {
  readSplitRatio(): number;
  writeSplitRatio(ratio: number): void;
}

/** 主题偏好窄端口。 */
export interface ThemePreferencePort {
  readTheme(): ThemePreference;
  writeTheme(theme: ThemePreference): void;
}

/** 工作台持久化用户偏好端口（软换行 + 分栏比例 + 界面主题）。 */
export interface PreferencesPort extends SplitPreferencePort, ThemePreferencePort {
  readSoftWrap(): boolean;
  writeSoftWrap(softWrap: boolean): void;
}

/** 纯内存用户偏好桩：用于单测或无持久化环境，写入时遵守同样边界校验。 */
export function createMemoryPreferencesPort(initial?: {
  softWrap?: boolean;
  splitRatio?: number;
  theme?: ThemePreference;
}): PreferencesPort {
  let softWrap = initial?.softWrap ?? DEFAULT_SOFT_WRAP;
  let splitRatio =
    initial?.splitRatio !== undefined
      ? splitPreferenceSchema.parse({version: 1, ratio: initial.splitRatio}).ratio
      : DEFAULT_SPLIT_RATIO;
  let theme: ThemePreference =
    initial?.theme !== undefined
      ? (() => {
          const parsed = themePreferenceSchema.parse({
            version: 1,
            mode: initial.theme.mode,
            themeId: initial.theme.themeId,
          });
          return {mode: parsed.mode, themeId: parsed.themeId};
        })()
      : DEFAULT_THEME_PREFERENCE;

  return {
    readSoftWrap: () => softWrap,
    writeSoftWrap: (value) => {
      softWrap = softWrapPreferenceSchema.parse({version: 1, softWrap: value}).softWrap;
    },
    readSplitRatio: () => splitRatio,
    writeSplitRatio: (ratio) => {
      splitRatio = splitPreferenceSchema.parse({version: 1, ratio}).ratio;
    },
    readTheme: () => theme,
    writeTheme: (value) => {
      const parsed = themePreferenceSchema.parse({
        version: 1,
        mode: value.mode,
        themeId: value.themeId,
      });
      theme = {mode: parsed.mode, themeId: parsed.themeId};
    },
  };
}
