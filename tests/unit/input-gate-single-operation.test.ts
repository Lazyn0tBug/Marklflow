// @vitest-environment node
import {it, expect} from 'vitest';
import {
  createInputGate,
  isModifierCode,
  WHEEL_STREAM_GAP_MS,
} from '../../src/application/input/inputGate';
import {checkModuleSource} from '../../scripts/check-module-boundaries';

/**
 * **输入门限** ✓ ⇒⇒ 纯规则 ⇒⇒ 单测即可 ⇒⇒ ⇒④（总体设计 §4.3.1、`INV-SYNC-16`、`INV-SYNC-7`）
 */

it('按着键时来了指针，判为冲突，之后不再受理，直到 resume', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1})).toBe(
    'conflict',
  );
  expect(gate.interrupted()).toBe(true);
  expect(gate.accept({kind: 'wheel', view: 'editor'})).toBe('interrupted');
  gate.resume();
  expect(gate.interrupted()).toBe(false);
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
});

it('不区分视图：同一视图里键盘与指针交叠也是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'pointer-down', view: 'editor', pointerId: 1, buttons: 1});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false})).toBe(
    'conflict',
  );
});

it('合成期间来了滚轮或点击大纲，都是冲突', () => {
  const wheel = createInputGate();
  wheel.accept({kind: 'composition-start', view: 'editor'});
  expect(wheel.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');

  const outline = createInputGate();
  outline.accept({kind: 'composition-start', view: 'editor'});
  expect(outline.accept({kind: 'pointer-down', view: 'outline', pointerId: 1, buttons: 1})).toBe(
    'conflict',
  );
});

it('合成结束后键盘这一路不残留：输入法吞掉的键没有配对的抬起', () => {
  const gate = createInputGate();
  // **合成开始** ⇒⇒ 键盘这一路在进行 ⇒⇒ ⇒④
  expect(gate.accept({kind: 'composition-start', view: 'editor'})).toBe('accepted');
  /**
   * **合成期按下的键** ⇒⇒ 输入法吞掉了抬起 ⇒⇒ 不进"按着的键" ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 留下来 ⇒⇒ 合成结束后键盘这一路一直被占着 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 下一个键被判成第二台设备 ⇒⇒ 用户在正常打字时被弹窗打断 ⇒⇒ ⇒④
   */
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'composition-end'})).toBe('accepted');
  // **合成结束后按另一个键** ⇒⇒ 不判冲突 ⇒⇒ ⇒④
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false})).toBe(
    'accepted',
  );
});

it('按着指针时来了滚轮，是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1});
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
});

it('同一个操作：同一个键的自动重复、合成期间的按键，都不算冲突', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  // **同一个键的自动重复 ⇒⇒ 同一个操作** ⇒⇒ ⇒④
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'composition-start', view: 'editor'})).toBe('accepted');
  // **合成期间的按键 ⇒⇒ 还是那一台** ⇒⇒ ⇒④
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.interrupted()).toBe(false);
});

/**
 * **键盘规则**（总体设计 §4.3.1「两个普通键同时按着是两个操作」、`INV-SYNC-16`）⇒⇒ ⇒④
 * ⇒⇒ 滚键放行 ⇒⇒ 规则 1：按着的键已自动重复、又按下另一个 ⇒⇒ 冲突 ⇒⇒
 * 规则 2：别的键按着时这个键发出自动重复 ⇒⇒ 冲突 ⇒⇒ 组合键放行 ⇒⇒ ⇒④
 */
it('滚键放行：B 按着、D 按下、B 抬起、D 抬起', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false})).toBe(
    'accepted',
  );
  gate.accept({kind: 'key-up', code: 'KeyB'});
  gate.accept({kind: 'key-up', code: 'KeyD'});
  expect(gate.interrupted()).toBe(false);
});

it('滚键之后只剩一个键按着，它的自动重复放行', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false});
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false});
  gate.accept({kind: 'key-up', code: 'KeyB'});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.interrupted()).toBe(false);
});

it('规则 1：B 已自动重复，再按下 D，是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false})).toBe(
    'conflict',
  );
  expect(gate.interrupted()).toBe(true);
});

it('规则 2：B、D 都按着时 D 发出自动重复，是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false});
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: true})).toBe(
    'conflict',
  );
  expect(gate.interrupted()).toBe(true);
});

it('B 重复过、抬起之后再按 D，不是冲突：重复记录随抬起作废', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false});
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: true});
  gate.accept({kind: 'key-up', code: 'KeyB'});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false})).toBe(
    'accepted',
  );
});

it('窗口失去焦点后，重复记录也作废', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false});
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: true});
  gate.accept({kind: 'blur'});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyD', repeat: false})).toBe(
    'accepted',
  );
});

it('组合键放行：Ctrl+B、Ctrl+Alt+Shift+C，修饰键按着自动重复也放行', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'ControlLeft', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'ControlLeft', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB', repeat: true})).toBe(
    'accepted',
  );
  gate.accept({kind: 'key-up', code: 'KeyB'});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'AltLeft', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'ShiftLeft', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyC', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.interrupted()).toBe(false);
});

it('合成中的按键放行：按着、重复、换键都不判冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'composition-start', view: 'editor'});
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyN', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyN', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyI', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyI', repeat: true})).toBe(
    'accepted',
  );
  expect(gate.interrupted()).toBe(false);
});

it('修饰键不算一路：按着 Shift 或 Ctrl 滚动是一个操作', () => {
  const gate = createInputGate();
  expect(isModifierCode('ShiftLeft')).toBe(true);
  expect(gate.accept({kind: 'key-down', view: 'preview', code: 'ShiftLeft', repeat: false})).toBe(
    'accepted',
  );
  expect(
    gate.accept({kind: 'key-down', view: 'preview', code: 'ControlRight', repeat: false}),
  ).toBe('accepted');
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
});

it('抬起之后再来另一路，不是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  gate.accept({kind: 'key-up', code: 'KeyA'});
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 2, buttons: 1})).toBe(
    'accepted',
  );
  gate.accept({kind: 'pointer-up', pointerId: 2});
  gate.accept({kind: 'composition-start', view: 'editor'});
  gate.accept({kind: 'composition-end'});
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
});

it('buttons 为 0 的按下不算按住：之后的输入不会因此冲突', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'pointer-down', view: 'editor', pointerId: 1, buttons: 0})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
});

it('buttons 为 0 的按下撞上键盘那一路，是冲突：它是一次性的指针信号', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 0})).toBe(
    'conflict',
  );
});

it('窗口失去焦点后，按着的状态作废', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  gate.accept({kind: 'blur'});
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1})).toBe(
    'accepted',
  );
});

it('窗口失去焦点后，滚轮串也作废', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  gate.accept({kind: 'blur'});
  // **串已经作废 ⇒⇒ 这一下是新的一串 ⇒⇒ 与键盘不冲突** ⇒⇒ ⇒④
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  clock += WHEEL_STREAM_GAP_MS + 1;
});

it('打断期间的抬起照样记账，resume 后从干净的状态开始', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  gate.accept({kind: 'wheel', view: 'preview'});
  expect(gate.accept({kind: 'key-up', code: 'KeyA'})).toBe('accepted');
  gate.resume();
  expect(gate.inputView()).toBeNull();
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1})).toBe(
    'accepted',
  );
});

it('输入视图跟着最近一次被接受的输入；冲突的那次不改它；清空后为空', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  expect(gate.inputView()).toBeNull();
  gate.accept({kind: 'wheel', view: 'editor'});
  expect(gate.inputView()).toBe('editor');
  clock += WHEEL_STREAM_GAP_MS + 1;
  gate.accept({kind: 'wheel', view: 'preview'});
  expect(gate.inputView()).toBe('preview');
  clock += WHEEL_STREAM_GAP_MS + 1;
  gate.accept({kind: 'key-down', view: 'preview', code: 'PageDown', repeat: false});
  expect(gate.accept({kind: 'pointer-down', view: 'outline', pointerId: 1, buttons: 1})).toBe(
    'conflict',
  );
  expect(gate.inputView()).toBe('preview');
  gate.resume();
  gate.accept({kind: 'wheel', view: 'editor'});
  gate.clearInputView();
  expect(gate.inputView()).toBeNull();
});

it('修饰键不改输入视图', () => {
  const gate = createInputGate();
  gate.accept({kind: 'wheel', view: 'preview'});
  gate.accept({kind: 'key-down', view: 'editor', code: 'ShiftLeft', repeat: false});
  expect(gate.inputView()).toBe('preview');
});

it('门限是纯模块：不能引用组件、同步层或 DOM', () => {
  expect(
    checkModuleSource('src/application/input/inputGate.ts', "import '../sync/viewSync'"),
  ).not.toEqual([]);
  expect(
    checkModuleSource('src/application/input/inputGate.ts', "import '../../components/x'"),
  ).not.toEqual([]);
  expect(checkModuleSource('src/application/input/inputGate.ts', 'document.body')).not.toEqual([]);
  expect(
    checkModuleSource('src/application/sync/viewSync.ts', "import '../input/inputGate'"),
  ).not.toEqual([]);
});

it('滚轮串进行中来了按键，是冲突', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
  clock += 16;
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'conflict',
  );
  expect(gate.interrupted()).toBe(true);
});

it('按着键开始滚轮，是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
});

it('滚轮串进行中来了指针按下，是冲突', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  clock += 16;
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1})).toBe(
    'conflict',
  );
});

it('同一串里的后续滚轮不冲突，落在别的视图也一样，并把输入视图更新为它落的那一栏', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
  expect(gate.inputView()).toBe('preview');
  clock += 16;
  expect(gate.accept({kind: 'wheel', view: 'editor'})).toBe('accepted');
  expect(gate.interrupted()).toBe(false);
  // **同一串的下一圈落在哪一栏 ⇒⇒ 输入视图就跟着走到那一栏** ⇒⇒ ⇒④
  expect(gate.inputView()).toBe('editor');
});

it('滚轮串结束（超过 100ms）后按键不冲突', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  clock += WHEEL_STREAM_GAP_MS + 1;
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.interrupted()).toBe(false);
});

it('间隔超过阈值的滚轮是新的一串：按着键时开始滚动仍是冲突', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  clock += WHEEL_STREAM_GAP_MS + 1;
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
});

it('平台标明的惯性滚轮不算输入：不冲突、不改输入视图', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false});
  expect(gate.accept({kind: 'wheel', view: 'preview', momentum: true})).toBe('accepted');
  expect(gate.interrupted()).toBe(false);
  expect(gate.inputView()).toBe('editor');
  /**
   * **惯性不是输入 ⇒⇒ 没有开始滚轮串** ⇒⇒ 这一下用户滚轮是新的一串 ⇒⇒ 与按着的键冲突 ⇒⇒ ⇒④
   */
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
});

it('平台标明的惯性滚轮不延续滚轮串：串仍按用户滚轮那一下定生死', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  clock += 16;
  expect(gate.accept({kind: 'wheel', view: 'preview', momentum: true})).toBe('accepted');
  /**
   * **从用户滚轮那一下算起已经超过 100ms** ⇒⇒ 串早就结束了 ⇒⇒ 惯性没有把它续上 ⇒⇒ 按键不冲突 ⇒⇒ ⇒④
   */
  clock += WHEEL_STREAM_GAP_MS;
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA', repeat: false})).toBe(
    'accepted',
  );
});

it('另一个指针按下是另一个操作：判为冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'pointer-down', view: 'editor', pointerId: 1, buttons: 1});
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 2, buttons: 1})).toBe(
    'conflict',
  );
});

it('同一个指针重复按下不算冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'pointer-down', view: 'editor', pointerId: 1, buttons: 1});
  expect(gate.accept({kind: 'pointer-down', view: 'editor', pointerId: 1, buttons: 3})).toBe(
    'accepted',
  );
});
