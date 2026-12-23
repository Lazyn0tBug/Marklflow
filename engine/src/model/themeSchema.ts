import {z} from 'zod';
import {documentColor} from '../policy/htmlRules';
import {CODE_THEME_IDS, DEFAULT_CODE_THEME} from './codeThemes';
import {DEFAULT_DIAGRAM_THEME, DIAGRAM_THEME_IDS} from './diagramThemes';
import {DEFAULT_FORMULA_THEME, FORMULA_THEME_IDS} from './formulaThemes';
import {LIGHT_PAPER_THEME_IDS} from './paperThemes';
import {PAPER_SIZE_NAMES} from './paperSizes';

const baseThemeSchema = z.object({
  fontFamily: z.enum(['sans', 'serif', 'mono']),
  fontSize: z.number().min(9).max(40),
  lineHeight: z.number().min(1).max(3),
  primaryColor: z.string().refine((v) => {
    try {
      documentColor(v);
      return true;
    } catch {
      return false;
    }
  }),
  paperTheme: z.enum([...LIGHT_PAPER_THEME_IDS, 'dark-slate']),
  codeTheme: z.enum(CODE_THEME_IDS).default(DEFAULT_CODE_THEME),
  diagramTheme: z.enum(DIAGRAM_THEME_IDS).optional(),
  /** 兼容历史存储字段：旧文档中的 `mermaidTheme` 在读入时自动归一到 `diagramTheme`，两者并存时以 `diagramTheme` 为准。 */
  mermaidTheme: z.enum(DIAGRAM_THEME_IDS).optional(),
  formulaTheme: z.enum(FORMULA_THEME_IDS).default(DEFAULT_FORMULA_THEME),
  paperSize: z.enum(PAPER_SIZE_NAMES),
  margins: z.object({
    top: z.number().min(0).max(60),
    bottom: z.number().min(0).max(60),
    left: z.number().min(0).max(60),
    right: z.number().min(0).max(60),
  }),
});

export const themeSchema = baseThemeSchema.transform(({mermaidTheme, diagramTheme, ...rest}) => ({
  ...rest,
  diagramTheme: diagramTheme ?? mermaidTheme ?? DEFAULT_DIAGRAM_THEME,
}));
