// @vitest-environment jsdom
import {afterEach, describe, expect, it} from 'vitest';
import {collectFindRanges} from '../../src/components/preview/usePreviewFindHighlight';
import {
  getFindQuery,
  setFindQuery,
  subscribeFindQuery,
} from '../../src/application/find/findQueryStore';

/**
 * **预览侧的查找高亮** ✓：命中收集在预览自己的可见文本上 ✓
 * ⇒⇒ 查询状态是外部存储 ✓（查找条写 ✓ 预览读 ✓）。
 */

afterEach(() => {
  setFindQuery({open: false, query: '', caseSensitive: false});
});

describe('collectFindRanges', () => {
  it('跨文本节点收集命中：Range 落在节点与节点内偏移上', () => {
    const root = document.createElement('div');
    root.append('第一个 段落');
    const second = document.createElement('span');
    second.append('段落 续');
    root.append(second);
    document.body.append(root);

    const ranges = collectFindRanges(root, '段落', false);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]!.startContainer).toBe(root.firstChild);
    expect(ranges[0]!.startOffset).toBe(4);
    expect(ranges[1]!.startContainer).toBe(second.firstChild);
    expect(ranges[1]!.startOffset).toBe(0);
    root.remove();
  });

  it('大小写不敏感按原文匹配；空查询返回空', () => {
    const root = document.createElement('div');
    root.append('End end END');
    document.body.append(root);
    expect(collectFindRanges(root, 'end', false)).toHaveLength(3);
    expect(collectFindRanges(root, 'end', true)).toHaveLength(1);
    expect(collectFindRanges(root, '', false)).toHaveLength(0);
    root.remove();
  });
});

describe('findQueryStore', () => {
  it('写后读一致；订阅者收到变更通知；同值不通知', () => {
    const seen: string[] = [];
    const unsubscribe = subscribeFindQuery(() => seen.push(getFindQuery().query));
    setFindQuery({open: true, query: '深', caseSensitive: false});
    expect(getFindQuery().query).toBe('深');
    expect(getFindQuery().open).toBe(true);
    setFindQuery({open: true, query: '深', caseSensitive: false});
    setFindQuery({open: false, query: '', caseSensitive: false});
    unsubscribe();
    expect(seen).toEqual(['深', '']);
  });

  it('任一字段变化都通知（订阅者拿整份状态自己挑字段）；整份同值才短路', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeFindQuery(() => seen.push(getFindQuery().open));
    setFindQuery({open: true, query: '', caseSensitive: false});
    setFindQuery({open: true, query: '', caseSensitive: true});
    setFindQuery({open: true, query: '', caseSensitive: true});
    unsubscribe();
    // 第一次翻开关通知 ✓；第二次改 caseSensitive 也通知（open 没变，值还是 true）✓；
    // 第三次整份同值 ⇒⇒ 短路 ✓。
    expect(seen).toEqual([true, true]);
  });
});
