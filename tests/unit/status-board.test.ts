import {readFileSync} from 'node:fs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {StatusBoard, paginationStatusItem, type StatusItem} from '../../src/application/status';
import {StatusBar} from '../../src/components/footer/StatusBar';
import {
  StatusBoardProvider,
  useStatusChannel,
} from '../../src/components/footer/StatusBoardContext';

describe('StatusBoard 纯模型与边界', () => {
  it('src/application/status 保持纯层：不碰 DOM、React 与平台层', () => {
    const file = 'src/application/status/statusBoard.ts';
    expect(checkModuleSource(file, "import React from 'react';")).not.toEqual([]);
    expect(checkModuleSource(file, 'document.body')).not.toEqual([]);
    expect(checkModuleSource(file, "import '../../platform/web/capture';")).not.toEqual([]);
    expect(checkModuleSource(file, "import '../../components/footer/StatusBar';")).not.toEqual([]);
    expect(checkModuleSource(file, "import './contributors';")).toEqual([]);
  });

  it('StatusBar 显示台组件本身不引入任何业务领域模块', () => {
    const source = readFileSync(process.cwd() + '/src/components/footer/StatusBar.tsx', 'utf8');
    expect(source).not.toContain('application/messages');
    expect(source).not.toContain('application/workspace');
    expect(source).not.toContain('workbenchPreviewRuntime');
  });

  it('按区位、优先级与顺序归类，相同状态推送去重不触发重绘', () => {
    const board = new StatusBoard();
    const listener = vi.fn();
    board.subscribe(listener);

    const compact: StatusItem = {
      id: 'env.cache',
      zone: 'left',
      order: 10,
      priority: 'compact',
      segments: [{text: '本地缓存', icon: 'database'}],
    };
    const essential: StatusItem = {
      id: 'draft.state',
      zone: 'left',
      order: 30,
      priority: 'essential',
      segments: [{text: '已保存'}],
    };
    const rightA: StatusItem = {
      id: 'metric.b',
      zone: 'right',
      order: 20,
      priority: 'essential',
      segments: [{text: '10 字符'}],
    };
    const rightB: StatusItem = {
      id: 'metric.a',
      zone: 'right',
      order: 10,
      priority: 'essential',
      segments: [{text: '共 2 页'}],
    };

    board.set('env', compact);
    board.set('draft', essential);
    board.set('metrics', [rightA, rightB]);
    expect(listener).toHaveBeenCalledTimes(3);

    const snap = board.snapshot();
    expect(snap.leftCompact.map((i) => i.id)).toEqual(['env.cache']);
    expect(snap.leftEssential.map((i) => i.id)).toEqual(['draft.state']);
    expect(snap.right.map((i) => i.id)).toEqual(['metric.a', 'metric.b']);

    // 推送结构完全相同的项：快照引用不变、不通知订阅者。
    board.set('metrics', [
      {...rightA, segments: [{text: '10 字符'}]},
      {...rightB, segments: [{text: '共 2 页'}]},
    ]);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(board.snapshot()).toBe(snap);

    board.remove('metrics');
    expect(listener).toHaveBeenCalledTimes(4);
    expect(board.snapshot().right).toEqual([]);
  });

  it('register 直连外部可订阅源并在卸载时释放上游订阅', () => {
    const board = new StatusBoard();
    const boardListener = vi.fn();
    board.subscribe(boardListener);

    let total = 2;
    let overflow: number[] = [];
    const upstream = new Set<() => void>();
    const emitUpstream = () => {
      for (const fn of upstream) fn();
    };

    const dispose = board.register(
      'preview.pagination',
      () => paginationStatusItem({state: 'ready', total, overflow}),
      (notify) => {
        upstream.add(notify);
        return () => upstream.delete(notify);
      },
    );

    expect(board.snapshot().right[0]?.dataAttributes?.['data-pagination-total']).toBe('2');
    expect(boardListener).toHaveBeenCalledTimes(1);

    // 上游空响（读数未变）不触发显示台刷新。
    emitUpstream();
    expect(boardListener).toHaveBeenCalledTimes(1);

    // 溢出变化后显示台收到更新。
    overflow = [1];
    emitUpstream();
    expect(boardListener).toHaveBeenCalledTimes(2);
    expect(board.snapshot().right[0]?.segments.map((s) => s.text)).toEqual([
      '共 2 页',
      '第 1 页内容超出页框',
    ]);

    // 释放通道后上游订阅清空、项随之移除。
    dispose();
    expect(upstream.size).toBe(0);
    expect(board.snapshot().right).toEqual([]);
  });
});

describe('StatusBar 显示台与子树通道集成', () => {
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

  it('任意子树组件可通过 useStatusChannel 发布与撤下状态项，不经 App 传参', () => {
    const board = new StatusBoard();

    function ChildFeature({label}: {label: string}) {
      useStatusChannel('feature.custom', {
        id: 'feature.custom',
        zone: 'right',
        order: 5,
        priority: 'essential',
        role: 'status',
        dataAttributes: {'data-custom-probe': label},
        segments: [{text: label, tone: 'accent'}],
      });
      return null;
    }

    act(() => {
      root.render(
        createElement(
          StatusBoardProvider,
          {board},
          createElement(ChildFeature, {label: '自定义通道 A'}),
          createElement(StatusBar, {board}),
        ),
      );
    });
    expect(host.querySelector('[data-custom-probe="自定义通道 A"]')?.textContent).toBe(
      '自定义通道 A',
    );

    act(() => {
      root.render(createElement(StatusBoardProvider, {board}, createElement(StatusBar, {board})));
    });
    expect(host.querySelector('[data-custom-probe]')).toBeNull();
  });

  it('分页状态项按 pending / error / ready 投影并只在 ready 时挂 data-pagination-total', () => {
    const board = new StatusBoard();
    act(() => {
      root.render(createElement(StatusBar, {board}));
    });

    act(() => {
      board.set('preview.pagination', paginationStatusItem({state: 'pending', total: 0}));
    });
    expect(host.textContent).toContain('排版更新中');
    expect(host.querySelector('[data-pagination-total]')).toBeNull();

    act(() => {
      board.set(
        'preview.pagination',
        paginationStatusItem({state: 'error', total: 0, error: '超时'}),
      );
    });
    expect(host.textContent).toContain('排版失败：超时');
    expect(host.querySelector('[data-pagination-total]')).toBeNull();

    act(() => {
      board.set(
        'preview.pagination',
        paginationStatusItem({state: 'ready', total: 4, overflow: [2, 3]}),
      );
    });
    const el = host.querySelector('[data-pagination-total="4"]');
    expect(el?.textContent).toContain('共 4 页');
    expect(el?.textContent).toContain('第 2、3 页内容超出页框');
  });
});
