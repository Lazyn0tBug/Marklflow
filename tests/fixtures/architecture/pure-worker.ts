import {RoleTaskScheduler} from '../../../src/application/tasks/roleScheduler';
import {IdentityGate} from '../../../src/application/tasks/identity';
import {markdownSha256} from '../../../src/application/tasks/previewIdentity';
import {analyzeMarkdown, extractOutline} from '@marklflow/engine/src/parse/markdown';
import {documentSchema} from '@marklflow/engine/src/model/documentSchema';
import {DEFAULT_THEME} from '@marklflow/engine/src/model/document';
const source = '# Worker 🧪\r\n\r\n$a+b$';
const input = {
  schemaVersion: 1,
  id: 'worker-probe',
  revision: 1,
  markdown: source,
  meta: {title: 'worker', createdAt: '2026-10-25T00:00:00Z', updatedAt: '2026-10-25T00:00:00Z'},
  theme: DEFAULT_THEME,
  options: {syntaxProfile: 'commonmark-gfm-v1', mathMode: 'mathml'},
};
const roleScheduler = new RoleTaskScheduler(
  new IdentityGate(),
  {now: () => 0, schedule: () => () => {}},
  () => undefined,
);
const roleQueueReady =
  roleScheduler.snapshot().queue.active.length === 0 && roleScheduler.snapshot().memory.accepted;
const result = {
  kind: 'ready',
  roleQueueReady,
  mdHash: markdownSha256(source),
  text: extractOutline('# Worker &copy; &NotEqualTilde;')[0]?.text,
  blocks: analyzeMarkdown(source).blocks,
  validAccepted: documentSchema.safeParse(input).success,
  invalidAccepted: documentSchema.safeParse({}).success,
  hasDOM: 'document' in globalThis || 'window' in globalThis,
};
self.postMessage(structuredClone(result));
