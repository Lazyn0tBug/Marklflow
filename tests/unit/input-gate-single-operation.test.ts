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
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'})).toBe('accepted');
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
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB'})).toBe('conflict');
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

it('按着指针时来了滚轮，是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1});
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
});

it('同一路里的连续输入不算冲突：打字时的键位重叠、合成中的按键', () => {
  const gate = createInputGate();
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'})).toBe('accepted');
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyB'})).toBe('accepted');
  expect(gate.accept({kind: 'composition-start', view: 'editor'})).toBe('accepted');
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyC'})).toBe('accepted');
  expect(gate.interrupted()).toBe(false);
});

it('修饰键不算一路：按着 Shift 或 Ctrl 滚动是一个操作', () => {
  const gate = createInputGate();
  expect(isModifierCode('ShiftLeft')).toBe(true);
  expect(gate.accept({kind: 'key-down', view: 'preview', code: 'ShiftLeft'})).toBe('accepted');
  expect(gate.accept({kind: 'key-down', view: 'preview', code: 'ControlRight'})).toBe('accepted');
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
});

it('抬起之后再来另一路，不是冲突', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'});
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
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'})).toBe('accepted');
});

it('窗口失去焦点后，按着的状态作废', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'});
  gate.accept({kind: 'blur'});
  expect(gate.accept({kind: 'pointer-down', view: 'preview', pointerId: 1, buttons: 1})).toBe(
    'accepted',
  );
});

it('打断期间的抬起照样记账，resume 后从干净的状态开始', () => {
  const gate = createInputGate();
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'});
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
  const gate = createInputGate(() => (clock += WHEEL_STREAM_GAP_MS + 1));
  expect(gate.inputView()).toBeNull();
  gate.accept({kind: 'wheel', view: 'editor'});
  expect(gate.inputView()).toBe('editor');
  gate.accept({kind: 'wheel', view: 'preview'});
  expect(gate.inputView()).toBe('preview');
  gate.accept({kind: 'key-down', view: 'preview', code: 'PageDown'});
  gate.accept({kind: 'pointer-down', view: 'outline', pointerId: 1, buttons: 1});
  expect(gate.inputView()).toBe('preview');
  gate.resume();
  gate.accept({kind: 'wheel', view: 'editor'});
  gate.clearInputView();
  expect(gate.inputView()).toBeNull();
});

it('修饰键不改输入视图', () => {
  const gate = createInputGate();
  gate.accept({kind: 'wheel', view: 'preview'});
  gate.accept({kind: 'key-down', view: 'editor', code: 'ShiftLeft'});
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

it('一串滚轮只算一个输入：惯性滚轮撞上刚开始的打字不打断', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  clock += 16;
  expect(gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'})).toBe('accepted');
  clock += 16;
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('accepted');
  expect(gate.interrupted()).toBe(false);
  // **同一串的后续滚轮不改输入视图** ⇒⇒ 键盘已经把它设成了编辑器 ⇒⇒
  expect(gate.inputView()).toBe('editor');
});

it('间隔超过阈值的滚轮是新的一串：按着键时开始滚动仍是冲突', () => {
  let clock = 0;
  const gate = createInputGate(() => clock);
  gate.accept({kind: 'wheel', view: 'preview'});
  gate.accept({kind: 'key-down', view: 'editor', code: 'KeyA'});
  clock += WHEEL_STREAM_GAP_MS + 1;
  expect(gate.accept({kind: 'wheel', view: 'preview'})).toBe('conflict');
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
