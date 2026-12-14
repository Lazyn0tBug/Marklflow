// @vitest-environment node
import {it, expect} from 'vitest';
import {createDraftPersister, type DraftPorts} from '../../src/application/drafts/draftPersister';
import type {DocumentRecord} from '../../src/core/model/document';

/**
 * **草稿落盘器** ✓ ⇒⇒ 每份文档至多一条"待落盘" ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §13.1 ⇒⇒ ⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒ ⇒④
 */

function doc(id: string, revision = 1): DocumentRecord {
  return {
    id,
    revision,
    markdown: `# ${id}`,
    meta: {title: id, createdAt: 0, updatedAt: 0},
    options: {mathMode: 'mathml', paperSize: 'a4', imageQuality: 1},
  } as unknown as DocumentRecord;
}

/** **一个可控的计时器** ⇒⇒ "到点"由用例说 ⇒⇒ 不依赖真时钟 ⇒⇒ ⇒④ */
function fakeClock() {
  const timers = new Map<number, () => void>();
  let next = 1;
  return {
    schedule: (run: () => void) => {
      const id = next++;
      timers.set(id, run);
      return id;
    },
    cancel: (timer: number) => {
      timers.delete(timer);
    },
    /** **到点** ⇒⇒ 只跑还没被撤掉的那些 ⇒⇒ ⇒④ */
    tick: () => {
      for (const [id, run] of [...timers]) {
        timers.delete(id);
        run();
      }
    },
    count: () => timers.size,
  };
}

/** **落盘器 ＋ 假计时器 ＋ 落盘记录** ⇒⇒ ⇒④ */
function setup() {
  const clock = fakeClock();
  const persisted: string[] = [];
  let failure: Error | undefined;
  const ports: DraftPorts<number> = {
    persist: (document) => {
      if (failure) throw failure;
      persisted.push(document.id + '@' + document.revision);
    },
    schedule: clock.schedule,
    cancel: clock.cancel,
  };
  return {
    clock,
    persisted,
    drafts: createDraftPersister(ports, {debounceMs: 700}),
    failWith: (error: Error | undefined) => {
      failure = error;
    },
  };
}

it('INV-DRAFT-1 排一次：到点才落，没到点不落', () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('a'));
  expect(persisted).toEqual([]);
  expect(drafts.hasPending()).toBe(true);
  clock.tick();
  expect(persisted).toEqual(['a@1']);
  expect(drafts.hasPending()).toBe(false);
});

it('INV-DRAFT-2/INV-DRAFT-3 重排即重置计时：只落一次，落的是最后那一份', () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('a', 1));
  drafts.queue(doc('a', 2));
  // **同一份文档只有一条计时** ⇒⇒ 前一条被撤了 ⇒⇒ ⇒④
  expect(clock.count()).toBe(1);
  clock.tick();
  expect(persisted).toEqual(['a@2']);
});

it('INV-DRAFT-4 flush：立刻落，去抖那一次之后不再落', async () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('a', 1));
  await drafts.flush(doc('a', 3));
  expect(persisted).toEqual(['a@3']);
  // **去抖那一次被撤了** ⇒⇒ 不会再落一次 ⇒⇒ ⇒④
  clock.tick();
  expect(persisted).toEqual(['a@3']);
});

it('INV-DRAFT-5 drop：撤掉待落的那条，不落', () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('a'));
  drafts.drop('a');
  clock.tick();
  expect(persisted).toEqual([]);
  expect(drafts.hasPending()).toBe(false);
  // **drop 一份没有的** ⇒⇒ 什么也不发生 ⇒⇒ ⇒④
  drafts.drop('b');
  expect(drafts.hasPending()).toBe(false);
});

it('INV-DRAFT-8 hasPending ＋ 订阅：排上、落掉、撤掉都通知', () => {
  const {clock, drafts} = setup();
  const seen: number[] = [];
  drafts.subscribe(() => seen.push(seen.length));
  drafts.queue(doc('a'));
  expect(seen.length).toBe(1);
  expect(drafts.hasPending()).toBe(true);
  drafts.drop('a');
  expect(seen.length).toBe(2);
  expect(drafts.hasPending()).toBe(false);
  drafts.queue(doc('b'));
  clock.tick();
  expect(seen.length).toBe(4);
});

it('INV-DRAFT-6 落盘失败：状态照样一致，那一份不丢（在会话里）', () => {
  const {clock, drafts, failWith} = setup();
  failWith(new Error('存不住'));
  drafts.queue(doc('a'));
  expect(() => clock.tick()).toThrow('存不住');
  // **失败的那一条不再占着位置** ⇒⇒ 会话里还是脏的 ⇒⇒ 下次编辑再排 ⇒⇒ ⇒④
  expect(drafts.hasPending()).toBe(false);
});

it('INV-DRAFT-7 dispose：收摊时撤掉还没落的那几条', () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('a'));
  drafts.queue(doc('b'));
  drafts.dispose();
  clock.tick();
  expect(persisted).toEqual([]);
  expect(drafts.hasPending()).toBe(false);
});

/**
 * **`INV-WB-18`** ⇒⇒ 关闭或删除之后，落盘器里没有那份文档的条目 ⇒⇒ ⇒④
 *
 * **关闭先 flush、删除 drop** ⇒⇒ 两份文档各走各的那条 ⇒⇒ ⇒④
 */
it('INV-WB-18：关闭先 flush、删除 drop，之后落盘器里没有那份文档的条目', async () => {
  const {clock, persisted, drafts} = setup();
  drafts.queue(doc('closed'));
  drafts.queue(doc('deleted'));
  // **关闭** ⇒⇒ 先落、再撤 ⇒⇒ ⇒④
  await drafts.flush(doc('closed'));
  // **删除** ⇒⇒ 撤掉待落的那条、不落 ⇒⇒ ⇒④
  drafts.drop('deleted');
  expect(drafts.hasPending()).toBe(false);
  clock.tick();
  expect(persisted).toEqual(['closed@1']);
});
