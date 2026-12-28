/**
 * 公式（Formula）呈现主题词表（三角色文档呈现模型）✓：
 *
 * **独立叶子模块（零外部导入）**：与 `codeThemes.ts`、`diagramThemes.ts` 同构，
 * 将代码、公式、图形作为并列的三类文档呈现管理对象；同时被 `themeSchema.ts`、
 * `document.ts`、`formulaPalettes.ts`、`documentPresentation.ts` 与设置面板 UI 消费 ✓。
 */

export const FORMULA_THEME_IDS = [
  'document-ink',
  'academic-navy',
  'soft-card',
  'dark-chalk',
] as const;

export type FormulaThemeId = (typeof FORMULA_THEME_IDS)[number];

export const DEFAULT_FORMULA_THEME: FormulaThemeId = 'document-ink';

export interface FormulaThemeOption {
  readonly id: FormulaThemeId;
  readonly label: string;
}

export const FORMULA_THEME_OPTIONS: readonly FormulaThemeOption[] = [
  {id: 'document-ink', label: '跟随正文'},
  {id: 'academic-navy', label: '学术蓝墨'},
  {id: 'soft-card', label: '浅灰卡片'},
  {id: 'dark-chalk', label: '深色板书'},
];

/** **公式主题归一化** ✓：缺省或未识别值安全回落至 `'document-ink'` ✓。 */
export function normalizeFormulaTheme(theme: string | undefined): FormulaThemeId {
  return (FORMULA_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as FormulaThemeId)
    : DEFAULT_FORMULA_THEME;
}
