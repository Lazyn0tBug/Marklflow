import {it, expect} from 'vitest';
import {
  previewScrollTrusted,
  contentSyncedSyncAllowed,
} from '../../src/application/sync/contentBaseline';

/**
 * 内容同步的基线 ✓ ⇒⇒ 纯规则 ✓ ⇒⇒ 单测即可 ✓ ⇒⇒ ⇒④
 *
 * **它管一件事** ✓ ⇒⇒ 基线成立没有 ✓ ⇒⇒ ⇒④
 */

it('基线不成立时，预览这次滚动不采信', () => {
  expect(previewScrollTrusted({contentSynced: false})).toBe(false);
});

it('基线成立时，预览这次滚动采信', () => {
  expect(previewScrollTrusted({contentSynced: true})).toBe(true);
});

it('基线成立时，内容驱动的位置同步可以做', () => {
  expect(contentSyncedSyncAllowed({contentSynced: true})).toBe(true);
});

it('基线不成立时，内容驱动的位置同步不做', () => {
  expect(contentSyncedSyncAllowed({contentSynced: false})).toBe(false);
});
