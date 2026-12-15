import {it, expect, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {ExportModal} from '../../src/components/export/ExportModal';
import {ResourceSet} from '@marklflow/engine/src/export/resourceSet';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';

/**
 * **导出目标的那一排** ✓ ⇒⇒ **它是横着的** ✓ ⇒⇒ 六个目标 ⇒⇒ 一次只选中一个 ✓ ⇒⇒
 *
 * **这里盯住的是契约** ✓ ⇒⇒ 角色（radiogroup / radio ✓）⇒⇒ 选中态（aria-checked ✓）
 * ⇒⇒ 无障碍名（**全名** ✓ ⇒⇒ 端到端那批用例就是按它找控件的 ✓）
 * ⇒⇒ 卡上只有**短名** ✓ ⇒⇒ 全名在**下面那张卡**里 ✓ ⇒⇒
 */

/** 把导出对话框摆出来 ✓ ⇒⇒ 那些断言才有东西可看 ✓ ⇒⇒ */
async function openDialog(): Promise<() => Promise<void>> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const doc = createNewDocument('Targets');
  await act(async () => {
    root.render(
      createElement(ExportModal, {
        isOpen: true,
        onClose: () => {},
        document: doc,
        mathMode: 'svg',
        resources: new ResourceSet(undefined),
      }),
    );
  });
  return async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  };
}

/** 目标那一组 ✓ ⇒⇒ 就是那**一个** radiogroup ✓ ⇒⇒ */
function targetGroup(): HTMLElement {
  const group = document.body.querySelector<HTMLElement>('#export-overlay [role="radiogroup"]');
  expect(group, '导出目标那组单选不在').not.toBeNull();
  return group!;
}

/** 组里的那些张卡 ✓ ⇒⇒ */
function targetCards(): HTMLElement[] {
  return [...targetGroup().querySelectorAll<HTMLElement>('[role="radio"]')];
}

it('导出目标是**一组单选** ✓ ⇒⇒ 六个目标 ⇒⇒ 只有一个被选中 ⇒⇒', async () => {
  const close = await openDialog();
  try {
    const group = targetGroup();
    expect(group.getAttribute('aria-label')).toBe('导出目标格式');
    const cards = targetCards();
    expect(cards.length).toBe(6);
    expect(cards.filter((card) => card.getAttribute('aria-checked') === 'true').length).toBe(1);
    // **点另一张 ⇒⇒ 选中的就换过去** ✓ ⇒⇒ 旧的取消 ✓ ⇒⇒ 新的选中 ✓ ⇒⇒
    const word = cards.find((card) => card.getAttribute('aria-label')?.includes('Word 原生文档'))!;
    await act(async () => {
      word.click();
    });
    const after = targetCards();
    expect(after.filter((card) => card.getAttribute('aria-checked') === 'true').length).toBe(1);
    expect(word.getAttribute('aria-checked')).toBe('true');
  } finally {
    await close();
  }
});

it('卡上只有**短名** ✓ ⇒⇒ 全名在下面那张卡里 ⇒⇒', async () => {
  const close = await openDialog();
  try {
    const word = targetCards().find((card) =>
      card.getAttribute('aria-label')?.includes('Word 原生文档'),
    )!;
    // **卡上没有全名** ✓ ⇒⇒ 全名不在卡上 ⇒⇒
    expect(word.textContent).toBe('Word 文档');
    await act(async () => {
      word.click();
    });
    // **下面那张卡讲的是它** ✓ ⇒⇒ 全名在那儿 ✓ ⇒⇒
    const detail = document.body.querySelector<HTMLElement>('[data-export-target-detail]')!;
    expect(detail.textContent).toContain('Word 原生文档 (.docx)');
  } finally {
    await close();
  }
});

it('推荐角标**不进格子的格位** ✓ ⇒⇒ 有没有它，卡的主内容一样 ⇒⇒', async () => {
  const close = await openDialog();
  try {
    const badge = document.body.querySelector<HTMLElement>('#export-overlay [data-slot="badge"]');
    expect(badge, '推荐角标不在').not.toBeNull();
    // **它是浮在卡上的** ✓ ⇒⇒ 它不进流 ⇒⇒ 卡的主内容不挪位 ✓ ⇒⇒
    expect(badge!.className).toContain('absolute');
    expect(badge!.parentElement?.getAttribute('role')).toBe('radio');
  } finally {
    await close();
  }
});
