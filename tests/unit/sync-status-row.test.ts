import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {StatusBar} from '../../src/components/footer/StatusBar';
import {
  documentStatusItems,
  draftStatusItem,
  resourcesStatusItem,
  syncStatusItem,
  type StatusBarResources,
  type StatusItem,
} from '../../src/application/status';
import {
  SYNC_STATUS_TEXTS,
  SYNC_FAILURE_HINT,
  SYNC_FAILURE_RETRY,
  RESOURCE_STATUS_TEXTS,
} from '../../src/application/messages';

/**
 * 状态区那一行 ✓（设计 §8.4 ✓、§8.6 ✓）。
 *
 * **失败是常驻状态** ✓ ⇒⇒ **不是一条通知** ✓ ⇒⇒ **给重试入口** ✓。
 */

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function buildItems(options: {
  syncStatus: 'none' | 'target-missing' | 'synced' | 'unsynced' | 'failed';
  onRetrySync?: (() => void) | undefined;
  resources?: StatusBarResources | undefined;
}): StatusItem[] {
  return [
    draftStatusItem({isDirty: false}),
    ...[
      resourcesStatusItem({resources: options.resources}),
      syncStatusItem({syncStatus: options.syncStatus, onRetrySync: options.onRetrySync}),
    ].filter((item): item is StatusItem => item !== null),
    ...documentStatusItems({
      charCount: 10,
      wordCount: 2,
      lineCount: 1,
      mathMode: 'mathml',
      revision: 3,
    }),
  ];
}

const render = (
  syncStatus: 'none' | 'target-missing' | 'synced' | 'unsynced' | 'failed',
  onRetrySync?: () => void,
) => {
  act(() => {
    root.render(createElement(StatusBar, {items: buildItems({syncStatus, onRetrySync})}));
  });
};

it('INV-SYNC-2 目标不在了就说清为什么，不与别的说法混着', () => {
  render('target-missing');
  // **那一行说清为什么保存灰着** ✓ ⇒⇒ **另存为是出路** ✓（§8.2 ✓、§8.6 ✓）。
  expect(host.textContent).toContain(SYNC_STATUS_TEXTS['target-missing']);
  // **不与别的说法混着说** ✓ ⇒⇒ 那三个各说各的 ✓（§8.4 ✓）。
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.synced);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.unsynced);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.failed);
  // **失败那一句的说清草稿还在不在这儿** ✓ ⇒⇒ 那是失败才有的 ✓。
  expect(host.textContent).not.toContain(SYNC_FAILURE_HINT);
});

it('INV-SYNC-3 失败就说失败，并说清草稿还在', () => {
  render('failed');
  // **失败有自己那一句** ✓ ⇒⇒ 不与"未同步"混着说 ✓（§8.6 ✓）。
  expect(host.textContent).toContain(SYNC_STATUS_TEXTS.failed);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.unsynced);
  // **说明草稿已在工作区、失败的是文件** ✓ ⇒⇒ 用户知道东西还在 ✓（§8.5 ✓）。
  expect(host.textContent).toContain(SYNC_FAILURE_HINT);
});

it('INV-SYNC-3 失败给重试入口', () => {
  const onRetry = vi.fn();
  render('failed', onRetry);
  const retry = [...host.querySelectorAll('button')].find((node) =>
    node.textContent?.includes(SYNC_FAILURE_RETRY),
  )!;
  expect(retry).toBeTruthy();
  act(() => retry.click());
  expect(onRetry).toHaveBeenCalledTimes(1);
});

it('INV-SYNC-9 没有同步目标时那一行整行不显示，只剩草稿那一行', () => {
  render('none');
  // **没有同步目标时只显示草稿那一行** ✓（§8.4 ✓）。
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.none);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.synced);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.failed);
});

it('INV-SYNC-10 已同步与未同步各说各的', () => {
  render('synced');
  expect(host.textContent).toContain(SYNC_STATUS_TEXTS.synced);
  expect(host.textContent).not.toContain(SYNC_STATUS_TEXTS.failed);
});

it('M6-2/M6-3 引用资源那一行：计数各说各的，没有未解析就不显示', () => {
  // **没有未解析的引用** ✓ ⇒⇒ 那一行整行不显示 ✓（与同步行同一形 ✓）。
  act(() => {
    root.render(
      createElement(StatusBar, {
        items: buildItems({syncStatus: 'none', resources: {pending: [], unavailable: []}}),
      }),
    );
  });
  expect(host.textContent).not.toContain(RESOURCE_STATUS_TEXTS.pending);
  expect(host.textContent).not.toContain(RESOURCE_STATUS_TEXTS.unavailable);
  // **待处理与不可用各说各的** ✓ ⇒⇒ 计数是快照的派生量 ✓（M6-3 ✓）。
  act(() => {
    root.render(
      createElement(StatusBar, {
        items: buildItems({
          syncStatus: 'none',
          resources: {
            pending: ['a.png', 'b.png'],
            unavailable: [{source: 'linked.png', reason: 'resource-link-rejected'}],
          },
        }),
      }),
    );
  });
  expect(host.textContent).toContain('有 2 ' + RESOURCE_STATUS_TEXTS.pending);
  expect(host.textContent).toContain('有 1 ' + RESOURCE_STATUS_TEXTS.unavailable);
  // **哪一处、为什么** ✓（设计《本地资源支持》§9 ✓）：悬停明细给逐条原因文案 ✓。
  const row = host.querySelector('[title*="linked.png"]');
  expect(row?.getAttribute('title')).toContain('路径里有链接');
});
