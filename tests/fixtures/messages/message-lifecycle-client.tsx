import {StrictMode, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {MessageCard, useMessageLifecycle} from '../../../src/presentation/messages';
import {ImportResultNotice} from '../../../src/components/message/ImportResultNotice';
import {NoticeList} from '../../../src/components/notice/NoticeList';
import {NOTICE_AUTO_HIDE_MS, noticeStore} from '../../../src/application/notices';
import '../../../src/presentation/messages/messages.css';

type Mode = 'normal' | 'zero' | 'no-change';

/**
 * **这一页是"首次导航"还是"被重载过"** ✓ ⇒⇒ `performance` 自己记着 ✓ ⇒⇒ 不用自己数 ✓。
 *
 * **为什么探针要带它** ✓：这条用例间歇红 ⇒⇒ 红的时刻页面状态是**夹具的初始状态** ⇒⇒
 * ⇒⇒ **那次点击的效果没有落地** ⇒⇒ 而"页面被整页重载过"是其中一种（其余见 CI-21 ✓）⇒⇒
 * ⇒⇒ **这一栏就是那个判据** ✓ ⇒⇒ 下一次红 ⇒⇒ 日志自己说是不是它 ✓ ⇒⇒⇒④
 */
const navigationType =
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
    ?.type ?? 'unknown';

/**
 * **页面级错误的计数** ✓ ⇒⇒ React 抛错 ⇒⇒ 开发模式下根树被卸载重挂 ⇒⇒ 状态归零 ✓
 * ⇒⇒ 那是另一种（"事件没进 React"那一族 ✓）⇒⇒ **这一栏是那个判据** ✓ ⇒⇒⇒④
 */
let pageErrors = 0;
window.addEventListener('error', () => {
  pageErrors += 1;
});
window.addEventListener('unhandledrejection', () => {
  pageErrors += 1;
});
function Item({
  id,
  mode,
  auto,
  onExit,
  onHide,
}: {
  id: number;
  mode: Mode;
  auto: boolean;
  onExit: (id: number) => void;
  onHide: () => void;
}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const dismiss = useMessageLifecycle({
    elementRef,
    leaving,
    autoHideMs: auto ? 160 : undefined,
    onHide: () => {
      onHide();
      setLeaving(true);
    },
    onExited: () => onExit(id),
  });
  return (
    <MessageCard
      elementRef={elementRef}
      className={`lifecycle-${mode}`}
      leaving={leaving}
      body={`实例 ${id}`}
      onClose={dismiss}
      ariaLabel="生命周期夹具"
      role="status"
      detail="子元素过渡不得影响父卡片退出"
      expanded
    />
  );
}

function Sample() {
  const serial = useRef(0);
  const [item, setItem] = useState<{id: number; mode: Mode; auto: boolean} | null>(null);
  const [exits, setExits] = useState<number[]>([]);
  const [hides, setHides] = useState(0);
  /** **一批结果** ⇒⇒ 主人是这里 ⇒⇒ 正在退场也在这儿 ⇒⇒⇒④ */
  const [batch, setBatch] = useState<{id: number; failed: boolean; leaving: boolean} | null>(null);

  /**
   * **探针** ⇒⇒ 把"那一批"与通知列表挂到 window 上 ⇒⇒ 探针在那一刻问它 ⇒⇒⇒④
   *
   * **它要回答什么** ⇒⇒ 那一批是被**退场**收走的、还是被 React 直接**摘了** ⇒⇒⇒④
   * ⇒⇒ 两种情况在断言里长得一样（都是"不在 DOM 里"）⇒⇒⇒④
   *
   * **它只在 `?probe=1` 时装上** ⇒⇒ 平时夹具与产品一样干净 ⇒⇒ 不改时序 ⇒⇒⇒④
   */
  useEffect(() => {
    if (!location.search.includes('probe=1')) return;
    const probe = window as unknown as {__probeState?: () => unknown};
    probe.__probeState = () => ({
      batch: batch ? {id: batch.id, failed: batch.failed, leaving: batch.leaving} : null,
      notices: noticeStore
        .list()
        .map((n) => ({id: n.id, message: n.message, leaving: n.leaving, category: n.category})),
      results: document.querySelectorAll('.mf-message-result').length,
      region: Boolean(document.querySelector('.mf-message')),
      exits: JSON.stringify(exits),
      hides,
      /** **这一页是首次导航还是被重载过** ✓ ⇒⇒ "reload" ⇒⇒ 页面被整页重载过 ✓ ⇒⇒⇒④ */
      navigation: navigationType,
      /** **距这一页加载过了多久** ✓ ⇒⇒ 比用例自己走的时间小很多 ⇒⇒ 中途重载过 ✓ ⇒⇒⇒④ */
      sinceLoad: Math.round(performance.now()),
      /** **页面级错误** ✓ ⇒⇒ 非零 ⇒⇒ React 抛过错 ⇒⇒ 根树被重挂过 ✓ ⇒⇒⇒④ */
      errors: pageErrors,
    });
  }, [batch, exits, hides]);

  /**
   * **探针** ⇒⇒ 谁把哪一条结果摘了、摘的时候它带着什么标志 ⇒⇒⇒④
   *
   * **退场收走的带 `leaving=true`** ⇒⇒ **直接摘的没有** ⇒⇒ 两者一眼可分 ⇒⇒⇒④
   */
  useEffect(() => {
    if (!location.search.includes('probe=1')) return;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of Array.from(record.removedNodes)) {
          if (!(node instanceof HTMLElement)) continue;
          const result = node.classList.contains('mf-message-result')
            ? node
            : node.querySelector('.mf-message-result');
          const card = node.classList.contains('mf-message-card')
            ? node
            : node.querySelector('.mf-message-card');
          const target = result ?? card;
          if (!target) continue;
          const probe = window as unknown as {__probeState?: () => unknown};
          console.log(
            '[probe] REMOVE ' +
              (result ? 'result' : 'card') +
              ' leaving=' +
              target.getAttribute('data-leaving') +
              ' text=' +
              (target.textContent || '').slice(0, 16) +
              ' state=' +
              JSON.stringify(probe.__probeState?.()),
          );
        }
      }
    });
    observer.observe(document.body, {childList: true, subtree: true});
    return () => observer.disconnect();
  }, []);
  const mount = (mode: Mode = 'normal', auto = false) =>
    setItem({id: ++serial.current, mode, auto});
  return (
    <>
      <style>{`
      .mf-message-card[class*="lifecycle-"] { transition: opacity 90ms, transform 180ms, background-color 1200ms; }
      .mf-message-card[class*="lifecycle-"][data-leaving] { background-color: #777; }
      .mf-message-card[class*="lifecycle-"] .mf-message-card__detail { transition: opacity 1500ms; }
      .mf-message-card[class*="lifecycle-"][data-leaving] .mf-message-card__detail { opacity: .1; }
      .mf-message-card[class*="lifecycle-"]::after { content: ''; display: block; width: 1px; height: 1px; background: currentColor; opacity: 1; transition: opacity 1500ms; }
      .mf-message-card[class*="lifecycle-"][data-leaving]::after { opacity: .1; }
      .mf-message-card.lifecycle-zero { transition-duration: 0s; }
      .mf-message-card.lifecycle-no-change[data-leaving] { opacity: 1; transform: none; }
      @starting-style { .mf-message-card[class*="lifecycle-"] { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .mf-message-card[class*="lifecycle-"] { transition-duration: 0s; } }
    `}</style>
      <nav>
        <button onClick={() => mount()}>挂载</button>
        <button onClick={() => mount('zero')}>零时长</button>
        <button onClick={() => mount('no-change')}>无目标变化</button>
        <button onClick={() => mount('normal', true)}>自动</button>
        <button onClick={() => setItem(null)}>卸载</button>
        <button
          onClick={() => {
            flushSync(() => mount());
            document
              .querySelector<HTMLButtonElement>('[aria-label="生命周期夹具"] button')
              ?.click();
          }}
        >
          同任务挂载关闭
        </button>
        <button onClick={() => noticeStore.push({tone: 'success', message: '普通成功通知'})}>
          成功通知
        </button>
        <button
          onClick={() =>
            noticeStore.push({tone: 'error', message: '保存失败通知', category: 'save-failed'})
          }
        >
          保存失败
        </button>
        <button onClick={() => setBatch({id: ++serial.current, failed: false, leaving: false})}>
          导入成功
        </button>
        <button onClick={() => setBatch({id: ++serial.current, failed: true, leaving: false})}>
          导入失败
        </button>
      </nav>
      <output data-exits>{JSON.stringify(exits)}</output>
      <output data-hides>{hides}</output>
      <textarea aria-label="编辑器" />
      <div className="mf-message" tabIndex={-1}>
        {item && (
          <Item
            key={item.id}
            {...item}
            onHide={() => setHides((count) => count + 1)}
            onExit={(id) => {
              setExits((previous) => [...previous, id]);
              setItem((current) => (current?.id === id ? null : current));
            }}
          />
        )}
        <NoticeList />
        {batch && (
          <ImportResultNotice
            key={batch.id}
            items={[
              {
                name: `${batch.id}.md`,
                status: batch.failed ? 'failed' : 'opened',
                message: batch.failed ? '失败' : '完成',
              },
            ]}
            leaving={batch.leaving}
            autoHideMs={batch.failed ? undefined : NOTICE_AUTO_HIDE_MS}
            onHide={() =>
              setBatch((current) =>
                current?.id === batch.id ? {...current, leaving: true} : current,
              )
            }
            onClose={() => setBatch((current) => (current?.id === batch.id ? null : current))}
          />
        )}
      </div>
    </>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing lifecycle fixture root');
createRoot(root).render(
  <StrictMode>
    <Sample />
  </StrictMode>,
);
