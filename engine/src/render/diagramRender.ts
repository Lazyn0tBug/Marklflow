import type {DomScheduling} from './domScheduling';
import {enginePorts} from '../export/enginePorts';
import type {DiagramThemeId} from '../model/diagramThemes';
import {renderDotToSVG} from './graphvizRender';
import {sanitizeDocumentHtml} from './htmlPolicy';
/** Existing limited DOT renderer; no new Graphviz implementation. */
export function renderDotDiagram(
  code: string,
  options: DomScheduling & {diagramTheme?: DiagramThemeId} = {},
): Promise<string> {
  return enginePorts().scheduler.step(
    options.priority ?? 'foreground',
    'engine',
    options.signal ?? new AbortController().signal,
    () => sanitizeDocumentHtml(renderDotToSVG(code, options.diagramTheme)),
  );
}
