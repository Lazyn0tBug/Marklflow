import {expect, it} from 'vitest';
import {isOurSourceFile} from './ourSourceFiles';

/**
 * **什么算"我们自己源码树里的一个文件"** ✓ ⇒⇒ **两个平台都得认** ✓ ⇒⇒⇒④
 *
 * **为什么这条要单写** ✓：判法在测试里 ⇒⇒ 它错了不会有人报错 ⇒⇒
 * 只是那几条盯着定位串的用例**在 Windows 上变成红的** ✓ ⇒⇒
 * 而**没人跑就没人知道** ✓ ⇒⇒ 那条判法自己得被盯着 ✓ ⇒⇒⇒④
 */

it('认得 macOS 上那个形状的路径', () => {
  expect(isOurSourceFile('/Users/someone/Marklflow/tests/unit/capture.test.ts')).toBe(true);
  expect(isOurSourceFile('/Users/someone/Marklflow/src/App.tsx')).toBe(true);
  expect(isOurSourceFile('/Users/someone/Marklflow/node_modules/vitest/dist/index.js')).toBe(false);
});

it('认得 Windows 上那个形状的路径', () => {
  // **Windows 的栈帧是反斜杠** ✓ ⇒⇒ 判法里写死 `/src/` ⇒⇒ 一条都不匹配 ⇒⇒
  // 定位串永远是空的 ⇒⇒ 盯着它的那几条用例在发布目标上必红 ✓ ⇒⇒⇒④
  expect(isOurSourceFile('C:\\Users\\someone\\Marklflow\\tests\\unit\\capture.test.ts')).toBe(true);
  expect(isOurSourceFile('C:\\Users\\someone\\Marklflow\\src\\App.tsx')).toBe(true);
  expect(
    isOurSourceFile('C:\\Users\\someone\\Marklflow\\node_modules\\vitest\\dist\\index.js'),
  ).toBe(false);
});
