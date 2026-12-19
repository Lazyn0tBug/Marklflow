import {z} from 'zod';
import {taskBudget} from './budget';

/**
 * **冻结的双 worker 政策** ✓（2026-12-19 起常量在代码 ✓——契约 JSON 不进交付物 ✓）
 * ⇒⇒ `docs/contracts/architecture-dual-worker-budget.json` 是**对账基准** ✓
 * ⇒⇒ `tasks-dual-worker-policy.test.ts` 盯住深相等 ✓ ⇒⇒ 下方 schema 用 `z.literal` 钉死每个值 ✓
 * ⇒⇒ 常量、schema、契约三者互证 ⇒⇒ 漂移无处藏 ✓ ⇒⇒⇒④
 */
const proposed = {
  schemaVersion: 5,
  status: 'R4 preview-only queues; export busy/snapshot/Web feedback handled independently',
  baseBudget: 'architecture-runtime-budget.json',
  workers: {
    foreground: 1,
    background: 1,
    maxActivePerWorker: 1,
    maxLiveComputeWorkers: 2,
    sharedDomLanes: 1,
  },
  queue: {
    previewKinds: 2,
    foregroundPending: 1,
    backgroundPendingPerDocumentAndKind: 1,
    backgroundPendingMaximum: 64,
    backgroundExecutionDeadlineStarts: 'dispatch',
  },
  memory: {
    accounting:
      'single scheduler admission: owned input estimates + task-local resource bytes + supplied runtime estimates + candidate output; no fixed runtime reservation or JSON multiplier; not physical heap measurement',
    overflow: 'report capacity or dispatch failure; do not increase workers',
  },
  mapping: {
    legacyComputeDom: 'execution environment; not foreground/background role',
    unchanged:
      'base input, total memory, generation deadlines, cancel grace, ready and regression thresholds remain unchanged',
  },
} as const;
export const dualWorkerPolicySchema = z
  .object({
    schemaVersion: z.literal(5),
    status: z.string(),
    baseBudget: z.literal('architecture-runtime-budget.json'),
    workers: z
      .object({
        foreground: z.literal(1),
        background: z.literal(1),
        maxActivePerWorker: z.literal(1),
        maxLiveComputeWorkers: z.literal(2),
        sharedDomLanes: z.literal(1),
      })
      .strict(),
    queue: z
      .object({
        previewKinds: z.literal(2),
        foregroundPending: z.literal(1),
        backgroundPendingPerDocumentAndKind: z.literal(1),
        backgroundPendingMaximum: z.literal(64),
        backgroundExecutionDeadlineStarts: z.literal('dispatch'),
      })
      .strict(),
    memory: z.object({accounting: z.string(), overflow: z.string()}).strict(),
    mapping: z.object({legacyComputeDom: z.string(), unchanged: z.string()}).strict(),
  })
  .strict()
  .superRefine((policy, context) => {
    if (
      policy.queue.backgroundPendingMaximum !==
      taskBudget.memory.sessions * policy.queue.previewKinds
    )
      context.addIssue({code: 'custom', message: 'Dual-worker policy exceeds base capacity'});
  });
function freeze<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child);
  return Object.freeze(value);
}
export const dualWorkerPolicy = freeze(dualWorkerPolicySchema.parse(proposed));
export function backgroundPendingCapacity(openSessions: number): number {
  if (
    !Number.isSafeInteger(openSessions) ||
    openSessions < 0 ||
    openSessions > taskBudget.memory.sessions
  )
    throw new Error('Invalid session count');
  return Math.min(
    dualWorkerPolicy.queue.backgroundPendingMaximum,
    openSessions * dualWorkerPolicy.queue.previewKinds,
  );
}
