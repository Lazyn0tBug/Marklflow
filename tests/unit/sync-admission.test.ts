// @vitest-environment node
import {it, expect} from 'vitest';
import {admitSync, type SyncRejection} from '../../src/application/sync/admission';

/**
 * **准入的判据是一张真值表** ✓ ⇒⇒ 判据整体对不对一次看清 ⇒⇒ ⇒④
 *
 * **为什么按真值表判** ⇒⇒ 逐行读 if 只能看出"这一行对不对" ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 真值表判的是**表达式** ⇒⇒ 组合漏了就是漏了 ⇒⇒ ⇒④
 *
 * **规则（人手写在这里，代码照它实现）** ✓ ⇒⇒
 * 1. 输入视图不是这一栏 ⇒⇒ 不算数（`not-the-input-view`）⇒⇒ ⇒④
 * 2. 是预览、而内容基线不成立 ⇒⇒ 不算数（`content-not-synced`）⇒⇒ ⇒④
 * 3. 其余 ⇒⇒ 算数 ⇒⇒ ⇒④
 */
type Expectation = SyncRejection | 'admitted';
const cases: {
  readonly view: 'editor' | 'preview';
  readonly inputView: 'editor' | 'preview' | 'outline' | null;
  readonly contentSynced: boolean;
  readonly expect: Expectation;
}[] = [
  // **输入视图是编辑器** ⇒⇒ 编辑器的视口变化算数 ⇒⇒ 不看基线 ⇒⇒ ⇒④
  {view: 'editor', inputView: 'editor', contentSynced: true, expect: 'admitted'},
  {view: 'editor', inputView: 'editor', contentSynced: false, expect: 'admitted'},
  // **输入视图是预览** ⇒⇒ 编辑器的视口变化不算数 ⇒⇒ ⇒④
  {view: 'editor', inputView: 'preview', contentSynced: true, expect: 'not-the-input-view'},
  {view: 'editor', inputView: 'preview', contentSynced: false, expect: 'not-the-input-view'},
  {view: 'editor', inputView: 'outline', contentSynced: true, expect: 'not-the-input-view'},
  {view: 'editor', inputView: 'outline', contentSynced: false, expect: 'not-the-input-view'},
  {view: 'editor', inputView: null, contentSynced: true, expect: 'not-the-input-view'},
  {view: 'editor', inputView: null, contentSynced: false, expect: 'not-the-input-view'},
  // **输入视图是预览** ⇒⇒ 预览的视口变化算数 ⇒⇒ 基线不成立时不算 ⇒⇒ ⇒④
  {view: 'preview', inputView: 'preview', contentSynced: true, expect: 'admitted'},
  {view: 'preview', inputView: 'preview', contentSynced: false, expect: 'content-not-synced'},
  // **输入视图是编辑器** ⇒⇒ 预览的视口变化不算数 ⇒⇒ ⇒④
  {view: 'preview', inputView: 'editor', contentSynced: true, expect: 'not-the-input-view'},
  {view: 'preview', inputView: 'editor', contentSynced: false, expect: 'not-the-input-view'},
  {view: 'preview', inputView: 'outline', contentSynced: true, expect: 'not-the-input-view'},
  {view: 'preview', inputView: 'outline', contentSynced: false, expect: 'not-the-input-view'},
  {view: 'preview', inputView: null, contentSynced: true, expect: 'not-the-input-view'},
  {view: 'preview', inputView: null, contentSynced: false, expect: 'not-the-input-view'},
];

it('准入：输入视图是唯一的闸，预览还要看内容基线', () => {
  for (const entry of cases) {
    const admission = admitSync({
      view: entry.view,
      inputView: entry.inputView,
      contentSynced: entry.contentSynced,
    });
    if (entry.expect === 'admitted') expect(admission.admitted).toBe(true);
    else
      expect(admission).toEqual({
        admitted: false,
        reason: entry.expect,
      });
  }
});

it('准入：理由只有两种，且为否时一定带理由', () => {
  const reasons = new Set<string>();
  for (const view of ['editor', 'preview'] as const)
    for (const inputView of ['editor', 'preview', 'outline', null] as const)
      for (const contentSynced of [true, false]) {
        const admission = admitSync({view, inputView, contentSynced});
        if (admission.admitted) expect(admission).toEqual({admitted: true});
        else reasons.add(admission.reason);
      }
  expect([...reasons].sort()).toEqual(['content-not-synced', 'not-the-input-view']);
});
