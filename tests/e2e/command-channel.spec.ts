import {test, expect, type Page} from './fixtures';

/**
 * **命令盒** ✓ ⇒⇒ 长度为一 ⇒⇒ 其余的丢掉并告警 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-and-document-2026-12-20.md) §11.2、§13.2 ⇒⇒⇒④
 *
 * **它要回答什么** ⇒⇒ 撞上了的命令 ⇒⇒ **进盒子**还是**被丢掉** ⇒⇒⇒④
 * ⇒⇒ 被丢掉的那一条 ⇒⇒ **弹窗告诉用户** ⇒⇒⇒④
 */

/** **导入的那份内容** ✓ ⇒⇒ 读得出来、写得进去 ⇒⇒⇒④ */
function source(name: string): string {
  return `# ${name}\n\nEND_${name}\n`;
}

async function ready(page: Page): Promise<void> {
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}

test('INV-BOX-2/INV-BOX-8 撞上了的命令：被丢掉的那一条弹窗告诉用户', async ({page}) => {
  await page.goto('/');
  await ready(page);
  /**
   * **同一个任务里下三条不同的命令** ⇒⇒ 第一条在跑、第二条进盒子、第三条被丢 ⇒⇒⇒④
   *
   * **为什么必须在同一个任务里** ⇒⇒ 那三步之间没有别的任务插进来 ⇒⇒
   * ⇒⇒ 流程的收尾要等微任务 ⇒⇒ 盒子不会在中途被腾空 ⇒⇒⇒④
   */
  await page.evaluate(() => {
    // **① 新建** ⇒⇒ 占着盒子 ⇒⇒⇒④
    document.querySelector<HTMLElement>('[title="创建新空白 Markdown 文档"]')?.click();
    // **② `Ctrl+S`** ⇒⇒ 进盒子 ⇒⇒⇒④
    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 's', ctrlKey: true, bubbles: true, cancelable: true}),
    );
    /**
     * **抬起那一下也得发** ⇒⇒ 输入门限按"按着的键"记状态 ⇒⇒⇒④
     * ⇒⇒ 不发抬起 ⇒⇒ 后面的点击就是"两路输入同时在进行" ⇒⇒ 那是另一条规则的弹窗 ⇒⇒⇒④
     */
    document.dispatchEvent(
      new KeyboardEvent('keyup', {key: 's', ctrlKey: true, bubbles: true, cancelable: true}),
    );
    // **③ 导入** ⇒⇒ 盒子满了 ⇒⇒ 这一条被丢掉 ⇒⇒⇒④
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) return;
    const transfer = new DataTransfer();
    transfer.items.add(new File(['# 导入的\n'], '导入的.md', {type: 'text/markdown'}));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));
  });
  // **被丢掉的那一条 ⇒⇒ 弹窗告诉用户** ⇒⇒⇒④
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('导入没有执行')).toBeVisible();
  // **知道了 ⇒⇒ 弹窗收走** ⇒⇒⇒④
  await page.getByRole('button', {name: '知道了'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('INV-BOX-1 导入在飞时关标签：那条命令进盒子，导入完了才关掉', async ({page}) => {
  /**
   * **拖住文件读** ⇒⇒ 导入在飞 ⇒⇒⇒④
   *
   * **为什么在测试侧拖** ⇒⇒ 导入在网页端几毫秒就完了 ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 不拖就撞不上"在飞"那一刻** ⇒⇒⇒④
   */
  await page.addInitScript(() => {
    const original = FileReader.prototype.readAsArrayBuffer;
    FileReader.prototype.readAsArrayBuffer = function (blob: Blob) {
      setTimeout(() => original.call(this, blob), 1500);
    };
  });
  await page.goto('/');
  await ready(page);
  // **导入这一条命令在飞** ⇒⇒⇒④
  await page.setInputFiles('input[type="file"]', {
    name: '导入的.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(source('导入的'), 'utf8'),
  });
  // **关一个标签页 ⇒⇒ 那一条进盒子** ⇒⇒⇒④
  const first = page.getByRole('tab').first();
  const title = ((await first.textContent()) ?? '').trim();
  await page.getByRole('button', {name: `关闭 ${title}`, exact: true}).click();
  // **盒子里那一条看得见** ⇒⇒⇒④（§11.5 ✓）
  await expect(page.getByText('等待中：关闭')).toBeVisible();
  // **导入完了 ⇒⇒ 盒子里那一条才跑** ⇒⇒ 那个标签页没了 ⇒⇒⇒④
  await expect(page.getByRole('tab', {name: title, exact: true})).toHaveCount(0, {timeout: 15000});
});

test('INV-BOX-3 连按两次新建：两份都在，第二条没有被合并掉', async ({page}) => {
  await page.goto('/');
  await ready(page);
  const before = await page.getByRole('tab').count();
  /**
   * **同一个任务里按两次** ⇒⇒⇒④
   *
   * **为什么同一个任务** ⇒⇒ 那是"手快"的最短路径 ⇒⇒⇒④
   */
  await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>('[title="创建新空白 Markdown 文档"]');
    button?.click();
    button?.click();
  });
  /**
   * **两份都在** ⇒⇒⇒④
   *
   * **这一条钉的是什么** ⇒⇒ "每次都是新的一份"的那几条**不参与合并** ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 合并会把第二次新建静默吞掉 ⇒⇒ 用户什么反馈都收不到** ⇒⇒⇒④
   */
  await expect(page.getByRole('tab')).toHaveCount(before + 2, {timeout: 10000});
});
