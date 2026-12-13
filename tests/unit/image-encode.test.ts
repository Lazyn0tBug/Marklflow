import {expect, it} from 'vitest';
import {assertEncodedAvif, isAvifHeader} from '../../src/core/platform/web/imageExport';
import {AvifUnsupportedError, ImageEncodeError} from '../../src/core/model/exportErrors';
import samples from '../fixtures/image-signature/samples.json';

/**
 * **编码层（web 根）的层用例** ✓ ⇒⇒
 *
 * **这一层是什么** ⇒⇒ 画布 ⇒⇒ 目标格式的字节 ✓ ⇒⇒ 判据是**类型 + 字节头** ✓ ⇒⇒ ⇒④
 *
 * **为什么能用替身** ⇒⇒ 这一层的**最外层是浏览器的编码器** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 替掉它（给一份现成的字节 ✓）⇒⇒ 里头的判据跑的是**真实现** ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④（`INV-TEST-2`：层用例跑真实现 ✓ ⇒⇒ 只把最外层换成替身 ✓）⇒⇒ ⇒④
 *
 * **真画布那一条** ⇒⇒ 在真浏览器里量 ⇒⇒ `tests/e2e/image-encode.spec.ts` ✓ ⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U2 ✓）⇒⇒ ⇒④
 */

const bytes = (base64: string) => new Uint8Array(Buffer.from(base64, 'base64'));

/** **是不是 PNG** ⇒⇒ 那八个魔数字节 ✓ ⇒⇒ ⇒④ */
function isPngBytes(value: Uint8Array): boolean {
  return (
    value[0] === 0x89 &&
    value[1] === 0x50 &&
    value[2] === 0x4e &&
    value[3] === 0x47 &&
    value[4] === 0x0d &&
    value[5] === 0x0a &&
    value[6] === 0x1a &&
    value[7] === 0x0a
  );
}

it('INV-ART-AVIF-1 accepts real AVIF bytes and hands back exactly those bytes', async () => {
  // **契约 `INV-ART-AVIF-1`** ⇒⇒ 后缀是 .avif 而内容不是 AVIF 即违约 ✓ ⇒⇒ ⇒④
  const sample = bytes(samples.samples.avif.base64);
  expect(isAvifHeader(sample)).toBe(true);
  const blob = new Blob([sample], {type: samples.samples.avif.declaredMime});
  const accepted = await assertEncodedAvif(blob);
  expect(new Uint8Array(await accepted.arrayBuffer())).toEqual(sample);
});

it('INV-ART-AVIF-2 refuses bytes that are not AVIF instead of passing them off as AVIF', async () => {
  // **契约 `INV-ART-AVIF-2`** ⇒⇒ 编不出来就报错 ⇒⇒ **不退回** ✓ ⇒⇒ ⇒④
  // **这一条正是浏览器静默退回时的样子** ⇒⇒ 实测：Chromium 的
  // `canvas.toBlob(cb, 'image/avif')` 给回的是 `image/png` ⇒⇒ ⇒④
  const png = bytes(samples.samples.png.base64);
  expect(isPngBytes(png)).toBe(true);
  const blob = new Blob([png], {type: 'image/png'});
  await expect(assertEncodedAvif(blob)).rejects.toBeInstanceOf(AvifUnsupportedError);
  // **没编出来时也不许给回一个 blob** ⇒⇒ 那正是"退回"的形状 ✓ ⇒⇒ ⇒④
  await expect(assertEncodedAvif(null)).rejects.toBeInstanceOf(AvifUnsupportedError);
});

it('refuses a blob whose type says AVIF but whose bytes are PNG', async () => {
  // **类型说是、字节不是** ⇒⇒ 那种也不许过 ⇒⇒ ⇒④
  // ⇒⇒ 契约是**字节级**的 ⇒⇒ 不只看类型那一句 ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ 而且它与"这个浏览器编不出"**不是一回事** ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ 前者是**环境事实**（改选 PNG 就能成 ✓）⇒⇒ 后者是**编码出了问题** ✓ ⇒⇒ ⇒④
  const png = bytes(samples.samples.png.base64);
  const lying = new Blob([png], {type: 'image/avif'});
  await expect(assertEncodedAvif(lying)).rejects.toBeInstanceOf(ImageEncodeError);
  // **两者不是同一个错** ⇒⇒ 机器码才分得开是哪一种 ⇒⇒ ⇒④
  await expect(assertEncodedAvif(new Blob([png], {type: 'image/png'}))).rejects.toBeInstanceOf(
    AvifUnsupportedError,
  );
});
