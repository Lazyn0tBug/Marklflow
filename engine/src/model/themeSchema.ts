import {z} from 'zod';
import {documentColor} from '../policy/htmlRules';
import {CODE_THEME_IDS, DEFAULT_CODE_THEME} from './codeThemes';
import {DEFAULT_MERMAID_THEME, MERMAID_THEME_IDS} from './mermaidThemes';
import {LIGHT_PAPER_THEME_IDS} from './paperThemes';
import {PAPER_SIZE_NAMES} from './paperSizes';
export const themeSchema = z.object({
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
  mermaidTheme: z.enum(MERMAID_THEME_IDS).default(DEFAULT_MERMAID_THEME),
  paperSize: z.enum(PAPER_SIZE_NAMES),
  margins: z.object({
    top: z.number().min(0).max(60),
    bottom: z.number().min(0).max(60),
    left: z.number().min(0).max(60),
    right: z.number().min(0).max(60),
  }),
});
