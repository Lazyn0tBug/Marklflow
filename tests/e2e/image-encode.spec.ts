import {test, expect} from './fixtures';

/**
 * **编码层（web 根）在真浏览器里** ✓ ⇒⇒
 *
 * **这一条量的是环境事实** ⇒⇒ 浏览器能不能编 AVIF ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 于是契约写成**二选一** ⇒⇒ 既不因环境假红、也不放过静默退回 ✓ ⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U2 ✓）⇒⇒ ⇒④
 * ⇒⇒ 契约：`docs/contracts/export-artifacts.json` 的 `INV-ART-AVIF-1` / `INV-ART-AVIF-2` ✓ ⇒⇒ ⇒④
 */

interface EncodeReport {
  claimedType: string;
  bytesLength: number;
  isAvifBytes: boolean;
  isPngBytes: boolean;
  decodedColour: number[] | null;
  colourMatches: boolean;
  outcome: 'encoded' | 'refused' | 'unknown';
  errorName: string;
}

test('the web encoding layer never passes PNG off as AVIF', async ({page}) => {
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/image-encode-probe.html');
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'ready', {timeout: 25000});
  const report = JSON.parse((await output.textContent()) || 'null') as EncodeReport;
  // **这台机器上浏览器能不能编 AVIF** ⇒⇒ 记一笔 ⇒⇒ 环境事实看得见 ⇒⇒ ⇒④
  console.log('编码层探针：' + JSON.stringify(report));

  if (report.outcome === 'encoded') {
    // **编出来了** ⇒⇒ 字节**确实是 AVIF** ⇒⇒ 契约 `INV-ART-AVIF-1` ✓ ⇒⇒ ⇒④
    expect(report.isAvifBytes, '编出来的不是 AVIF 字节').toBe(true);
    expect(report.isPngBytes, '编出来的是 PNG').toBe(false);
    expect(report.claimedType).toBe('image/avif');
    // **而且是那张画布的图** ⇒⇒ 不是随便一段字节 ✓ ⇒⇒ ⇒④
    expect(report.colourMatches, '解回来的颜色不对').toBe(true);
  } else {
    // **编不出来** ⇒⇒ 那是**明说** ⇒⇒ 不是闷掉 ⇒⇒ 契约 `INV-ART-AVIF-2` ✓ ⇒⇒ ⇒④
    expect(report.outcome).toBe('refused');
    expect(report.errorName, '拒绝时不是那个明确的错').toBe('AvifUnsupportedError');
    // **拒绝时不得产出任何字节** ⇒⇒ 绝不能给出一个改了后缀的 PNG ✓ ⇒⇒ ⇒④
    expect(report.bytesLength).toBe(0);
    expect(report.isPngBytes).toBe(false);
  }
});
