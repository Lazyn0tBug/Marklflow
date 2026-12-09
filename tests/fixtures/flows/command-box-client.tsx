import {useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {createFlowRunner} from '../../../src/application/flows/flowRunner';
import {createFlowEntry} from '../../../src/application/flows/flowEntry';
import {useChannelAlert} from '../../../src/components/workspace/channelAlert';
import {ChannelAlertDialog} from '../../../src/components/workspace/ChannelAlertDialog';
import '../../../src/index.css';

/**
 * **命令盒夹具** ✓ ⇒⇒ 盒子里那一条的时限取**半秒** ⇒⇒ ⇒④
 *
 * **它要回答什么** ⇒⇒ "等太久"那一支的**界面** ⇒⇒ 两键弹窗 ⇒⇒ 选了就回盒子 ⇒⇒ ⇒④
 *
 * **为什么是夹具页** ⇒⇒ 应用那一份的时限是 10 秒 ⇒⇒ 网页端没有一条流程跑得满 10 秒 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 端到端要碰它 ⇒⇒ 只能自己带一个半秒的盒子** ⇒⇒ ⇒④
 *
 * **用的是产品的那些件** ⇒⇒ 运行器、入口那条规矩、告警提示器、那个弹窗 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 夹具只决定"哪一条流程占着盒子"** ⇒⇒ 其余都是产品代码 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../../docs/design/workbench-model-2026-12-06.md) §11.2、§13.3 ⇒⇒ ⇒④
 */

/** **盒子里那一条的时限** ✓ ⇒⇒ 半秒 ⇒⇒ ⇒④ */
const WAIT_LIMIT_MS = 500;

function Sample() {
  const channelAlert = useChannelAlert();
  /**
   * **盒子建一次** ✓ ⇒⇒ 端口是稳的 ⇒⇒ ⇒④
   */
  const runner = useRef(
    createFlowRunner<unknown, unknown>(
      {
        ask: async () => {
          throw new Error('这条流程不提问');
        },
      },
      {waitLimitMs: WAIT_LIMIT_MS},
    ),
  ).current;
  /** **入口那条规矩** ✓ ⇒⇒ 产品代码 ⇒⇒ ⇒④ */
  const entry = useMemo(
    () => createFlowEntry(runner, {alert: channelAlert.alert}),
    [runner, channelAlert.alert],
  );
  const state = useSyncExternalStore(runner.subscribe, runner.state);
  /** **走完了的那些** ✓ ⇒⇒ 按走的顺序 ⇒⇒ ⇒④ */
  const [ran, setRan] = useState<string[]>([]);
  /** **放行那一条** ✓ ⇒⇒ 由用例说 ⇒⇒ ⇒④ */
  const release = useRef<(() => void) | undefined>(undefined);

  return (
    <>
      <nav>
        <button
          onClick={() => {
            void entry('长流程', async () => {
              // **占着盒子，直到用例放行** ⇒⇒ ⇒④
              await new Promise<void>((resolve) => {
                release.current = resolve;
              });
              setRan((list) => [...list, '长流程']);
            });
          }}
        >
          长流程
        </button>
        <button
          onClick={() => {
            void entry('第二条', async () => {
              setRan((list) => [...list, '第二条']);
            });
          }}
        >
          第二条
        </button>
        <button onClick={() => release.current?.()}>放行</button>
      </nav>
      <output data-current>{state.current ?? ''}</output>
      <output data-waiting>{state.waiting ?? ''}</output>
      <output data-ran>{ran.join(',')}</output>
      {channelAlert.request ? (
        <ChannelAlertDialog
          request={channelAlert.request}
          onConfirm={() => channelAlert.answer(true)}
          onCancel={() => channelAlert.answer(false)}
        />
      ) : null}
    </>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing command box fixture root');
createRoot(root).render(<Sample />);
