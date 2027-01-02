import {test, expect, type Page} from './fixtures';
import {sourceEditor} from './editor';

/**
 * **常驻工具盘** ✓（规格：`docs/specs/command-dock.md` ✓）：
 * 两层显隐（静息只露比例指示 ✓ 悬停 1s 展开工具环 ✓）✓ 比例随滚动 ✓ 回顶两侧同动 ✓
 * 座位开关有效 ✓ 全屏字义互换 ✓ 按住即拖（静息抓指示 ✓）✓ 默认右下 ✓
 * 近缘磁吸（16px 内才吸 ✓）自由停放 ✓ 缩放不钉默认 ✓ 位置不记忆（刷新回默认 ✓）。
 */

async function ready(page: Page): Promise<void> {
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}

/** **悬停展开** ✓：指针停在比例指示上满 2s ⇒⇒ `data-revealed` 翻真 ✓（INV-DOCK-7 ✓）。 */
async function revealTools(page: Page): Promise<void> {
  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await dock.getByRole('button', {name: '回到顶部'}).hover();
  await expect(dock).toHaveAttribute('data-revealed', 'true', {timeout: 3000});
}

test('坞：静息只露指示（默认右下），比例随滚动，点击中心盘两侧回顶', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill(
    '# 长文\n\n' +
      Array.from({length: 120}, (_, i) => `第 ${i} 段。这一段有一些内容。`).join('\n\n'),
  );
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  const dial = dock.getByRole('button', {name: '回到顶部'});
  await expect(dock).toBeVisible();
  await expect(dock).toHaveAttribute('data-revealed', 'false');
  await expect(dial).toHaveText('0%');

  // **默认落右下** ✓（规格"默认停在右下角" ✓）：贴状态栏让位线 ✓ 靠右缘 ✓。
  const viewport = page.viewportSize()!;
  const rest = (await dock.boundingBox())!;
  expect(rest.x + rest.width).toBeGreaterThanOrEqual(viewport.width - 24);
  expect(rest.y + rest.height).toBeGreaterThan(viewport.height - 64);
  expect(rest.y + rest.height).toBeLessThanOrEqual(viewport.height - 24);

  // **滚到半途** ✓：比例随之变化 ✓（预览滚动面的事实 ✓）。
  const preview = page.locator('[data-view=html] > .mf-view');
  await preview.evaluate((element) => {
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
  });
  await expect
    .poll(async () => {
      const text = await dial.textContent();
      return Number.parseInt(text ?? '0', 10);
    })
    .toBeGreaterThan(30);

  // **点击中心盘** ✓：编辑器回到顶部 ✓ 经同步链预览跟着到顶 ✓（INV-DOCK-3 ✓）。
  await dial.click();
  await expect(preview).toHaveJSProperty('scrollTop', 0);
  await expect(dial).toHaveText('0%');
});

test('坞：悬停展开工具环，座位开关各有效，可及名与顶栏错开', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 坐位\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await revealTools(page);
  // **切换预览区** ✓：预览列消失 ✓ 再点回来 ✓（TopBar 的按下态同步翻转 ✓）。
  await dock.getByRole('button', {name: '切换预览区'}).click();
  await expect(page.locator('[data-view=html]')).toHaveCount(0);
  await expect(
    page.getByRole('banner').getByRole('button', {name: '预览', exact: true}),
  ).not.toHaveAttribute('aria-pressed', 'true');
  await dock.getByRole('button', {name: '切换预览区'}).click();
  await expect(page.locator('[data-view=html] > .mf-view')).toBeVisible();

  // **切换大纲栏** ✓：侧栏开 ⇄ 收 ✓。信号用两处可靠事实：
  // 展开轨（WorkbenchLayout 层 ✓）与顶栏"大纲"的按下态 ✓
  //（侧栏自己的收起把手钉在零宽列边上 ⇒⇒ 收起后仍在 DOM 且探出一截 ✓ 不作信号 ✓）。
  const outlineTopBar = page.getByRole('banner').getByRole('button', {name: '大纲', exact: true});
  const expandRail = page.getByRole('button', {name: '大纲与文档'});
  await dock.getByRole('button', {name: '切换大纲栏'}).click();
  await expect(expandRail).toBeVisible();
  await expect(outlineTopBar).not.toHaveAttribute('aria-pressed', 'true');
  await dock.getByRole('button', {name: '切换大纲栏'}).click();
  await expect(expandRail).toHaveCount(0);
  await expect(outlineTopBar).toHaveAttribute('aria-pressed', 'true');
});

test('坞：全屏座位字义互换，进/出全屏', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 全屏\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await revealTools(page);
  const seat = dock.getByRole('button', {name: '进入全屏'});
  // **先等落盘** ✓：状态栏那一行作为"隐藏/恢复"的观察点 ✓。
  await expect(page.getByText('草稿已保存', {exact: true})).toBeVisible();
  await seat.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  // **字义互换** ✓（INV-DOCK-4 ✓）：同一个座位换成"退出全屏" ✓；
  // **全屏只留盘** ✓（2027-01-01 定案 ✓）：顶栏与状态栏隐藏 ✓ 唯一保留的工具栏是坞 ✓。
  const exitSeat = dock.getByRole('button', {name: '退出全屏'});
  await expect(exitSeat).toBeVisible();
  await expect(dock).toBeVisible();
  await expect(page.getByText('草稿已保存', {exact: true})).toBeHidden();
  // **exact** ✓：顶栏那颗"设置"与预览工具栏的"文档呈现样式设置"（样式 ✓ 仍在 ✓）靠它分开 ✓。
  await expect(page.getByRole('button', {name: '设置', exact: true})).toBeHidden();
  await exitSeat.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(dock.getByRole('button', {name: '进入全屏'})).toBeVisible();
  // **退出即恢复** ✓：顶栏与状态栏回来 ✓。
  await expect(page.getByText('草稿已保存', {exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: '设置', exact: true})).toBeVisible();
});

test('坞：设置里勾选全屏保留状态栏后，全屏中状态栏在（默认只留盘不受影响）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 全屏保留\n\n正文。');
  await ready(page);

  // **设置里勾「显示状态栏」** ✓：设置 → 工作台 → 全屏显示 ✓（偏好落盘 ✓）。
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const statusBarToggle = page.getByRole('checkbox', {name: '显示状态栏'});
  await expect(statusBarToggle).toBeVisible();
  await expect(statusBarToggle).not.toBeChecked(); // **默认不保留** ✓（只留盘 ✓）。
  await statusBarToggle.check();
  await page.keyboard.press('Escape'); // 关掉对话框 ✓。

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await revealTools(page);
  await dock.getByRole('button', {name: '进入全屏'}).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  // **勾了就保留** ✓：状态栏在全屏中仍在 ✓；顶栏没勾照样隐藏 ✓。
  await expect(page.getByText('草稿已保存', {exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: '设置', exact: true})).toBeHidden();
  await expect(dock).toBeVisible();

  // **退出恢复无关偏好** ✓：两块都回来 ✓。
  await dock.getByRole('button', {name: '退出全屏'}).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(page.getByRole('button', {name: '设置', exact: true})).toBeVisible();
});

test('设置：点「显示主工具栏」文字即选中（整行即控件 ✓ 不靠 label 转发 ✓）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await ready(page);

  await page.getByRole('button', {name: '设置', exact: true}).click();
  const row = page.getByRole('checkbox', {name: '显示主工具栏'});
  await expect(row).toBeVisible();
  await expect(row).not.toBeChecked();

  // **真坐标点文字区** ✓（不是框 ✓）：Windows WebView2 上 label 隐式转发失灵的那条路
  // 已不存在 ✓——行本体就是控件 ✓ 文字在控件里 ✓ 点哪都是切换 ✓。
  const box = (await row.boundingBox())!;
  const textX = box.x + box.width - 12;
  const textY = box.y + box.height / 2;
  await page.mouse.click(textX, textY);
  await expect(row).toBeChecked();

  // **往返恰好一次** ✓：再点一次回到未选 ✓——若发生双触发（旧路径转发 + 显式各一次 ✗）
  // 两下会互相抵消 ⇒⇒ 这一步把它当场抓住 ✓。
  await page.mouse.click(textX, textY);
  await expect(row).not.toBeChecked();

  // **键盘同路** ✓：聚焦后空格切换 ✓（button 的空格激活由 UA 完成 ✓ 真管线 ✓）。
  await row.focus();
  await page.keyboard.press(' ');
  await expect(row).toBeChecked();

  // **样式证据** ✓（AGENTS.md「样式改动要有样式证据」✓ computed style 是唯一证人 ✓）：
  // 选中填充 = `primary-bright` 旧 accent 观感 ✓——**轮询至 transition-colors 落定** ✓
  // （勾上瞬间 aria 先翻、颜色过渡 150ms 后到 ✗ 立即取值会拿到过渡起点的表面灰 ✓）；
  // Chromium 把颜色归一成 **oklab** 输出 ✓ primary-bright 的 oklab 亮度 = 0.704 ✓（表面灰是 0.205 ✓）。
  const boxSpan = row.locator('[data-slot="checkbox-box"]');
  await expect
    .poll(async () => boxSpan.evaluate((el) => getComputedStyle(el).backgroundColor), {
      timeout: 2000,
    })
    .toContain('0.704');

  // **悬停 = 反色** ✓（用户裁决 2027-01-02 ✓ 参照编辑区主题卡选中态的角色对调 ✓）：
  // 行底翻成深青面（surface-deep，oklab 亮度 0.277 ✓）+ 行字翻成亮青（ink-highlight，0.855 ✓）。
  await row.hover();
  await expect
    .poll(async () => row.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toContain('0.277');
  await expect
    .poll(async () => row.evaluate((el) => getComputedStyle(el).color))
    .toContain('0.855');

  // **下拉框同款反色** ✓（五个 select 共用配方常量 ✓）。
  const select = page.locator('#workbench-theme-mode');
  await select.hover();
  await expect
    .poll(async () => select.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toContain('0.277');

  // **按钮面同族反色** ✓（`mf-button:hover` 契约 ✓ utilities 段 ✓ 框内「完成」为证 ✓
  // 顶栏按钮在模态遮罩后悬停不到 ✓）——悬停供效一族 ✓ 不再有第二语法 ✓。
  const done = page.getByRole('button', {name: '完成'});
  await done.hover();
  await expect
    .poll(async () => done.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toContain('0.277');
  await expect
    .poll(async () => done.evaluate((el) => getComputedStyle(el).color))
    .toContain('0.855');

  await page.keyboard.press('Escape'); // 关掉对话框 ✓。
});

test('设置：面板内按下、面板外抬起不再误关（按下+抬起都落在遮罩才关 ✓）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await ready(page);

  await page.getByRole('button', {name: '设置', exact: true}).click();
  const row = page.getByText('显示状态栏', {exact: true});
  await expect(row).toBeVisible();

  // **抖动链重演** ✓：按下在文字上、拖出面板外抬起 ✓ 旧守卫把它当"点遮罩"误关 ✗ 新守卫不关 ✓。
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(8, 8, {steps: 4}); // 拖到遮罩区（视口左上角 ✓）
  await page.mouse.up();
  await expect(row).toBeVisible(); // **设置框还在** ✓。

  // **真点遮罩** ✓：按下与抬起都在遮罩 = 关 ✓。
  await page.mouse.move(8, 8);
  await page.mouse.down();
  await page.mouse.up();
  await expect(row).toBeHidden();
});

test('坞：窗口缩放后默认落点重摆（视口是受测状态 ✓ 不靠滚动唤醒 ✓）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await expect(dock).toBeVisible();
  // **缩到更小的视口、且全程不滚动** ✓：Windows 真机的场景是"几何恢复晚于首渲染" ✓
  // 旧实现首帧量一次就钉死 ⇒⇒ resize 不构成再渲染 ⇒⇒ 坞停在旧坐标（出界 ✗）直到滚动 ✗；
  // 受测状态 ⇒⇒ resize 即重摆 ⇒⇒ 坞回到新视口的右下 ✓。
  await page.setViewportSize({width: 800, height: 600});
  // **等重摆落定再量** ✓：resize ⇒⇒ setViewport ⇒⇒ 重渲染是异步链 ✓ 立即取 boundingBox
  // 会量到旧坐标（竞态 ✗ 早前那次绿是运气 ✓）⇒⇒ 轮询至右/下缘都收进新视口 ✓。
  await expect
    .poll(
      async () => {
        const after = (await dock.boundingBox())!;
        return after.x + after.width <= 800 && after.y + after.height <= 600;
      },
      {timeout: 3000},
    )
    .toBe(true);
  const box = (await dock.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(800);
  expect(box.y + box.height).toBeLessThanOrEqual(600);
  await expect(dock).toBeVisible();
});

test('坞：全屏中按 Esc 退出（退出门与坐位同一扇 ✓）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# Esc\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  await revealTools(page);
  await dock.getByRole('button', {name: '进入全屏'}).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(dock.getByRole('button', {name: '进入全屏'})).toBeVisible();
});

test('坞：静息按住指示盘即拖，近下缘松手吸附下缘', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 拖动\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  // **静息直接抓中心盘** ✓（按住即拖 ✓ 不必先展开 ✓）：位移超阈值 = 拖动 ✓。
  const dial = dock.getByRole('button', {name: '回到顶部'});
  const dialBox = (await dial.boundingBox())!;
  const viewport = page.viewportSize()!;
  const grabX = dialBox.x + dialBox.width / 2;
  const grabY = dialBox.y + dialBox.height / 2;

  // **拖到左半边、贴着下缘松手** ✓：落点进磁吸区 ⇒⇒ 吸附**下缘** ✓ x 落在左半 ✓。
  await page.mouse.move(grabX, grabY);
  await page.mouse.down();
  await page.mouse.move(viewport.width * 0.2, viewport.height - 6, {steps: 8});
  await page.mouse.up();

  const box = (await dock.boundingBox())!;
  expect(box.x + box.width / 2).toBeLessThan(viewport.width / 2);
  // 盘的底缘贴着"状态栏让位线"附近 ✓（钳制 ✓ 不出界 ✓）。
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 24);
  expect(box.y + box.height).toBeGreaterThanOrEqual(viewport.height - 60);
});

test('坞：离开磁吸区松手则自由停放', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 自由停放\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  const dial = dock.getByRole('button', {name: '回到顶部'});
  const dialBox = (await dial.boundingBox())!;
  const viewport = page.viewportSize()!;

  // **拖到视口中带松手** ✓：距四缘都远 ⇒⇒ 不吸附 ✓ 原地停 ✓。
  const dropX = Math.round(viewport.width * 0.35);
  const dropY = Math.round(viewport.height * 0.45);
  await page.mouse.move(dialBox.x + dialBox.width / 2, dialBox.y + dialBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dropX, dropY, {steps: 8});
  await page.mouse.up();

  const box = (await dock.boundingBox())!;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  expect(Math.abs(centerX - dropX)).toBeLessThanOrEqual(2);
  expect(Math.abs(centerY - dropY)).toBeLessThanOrEqual(2);
});

test('坞：仅缩放窗口不把默认位置写进会话（重载仍在默认右下）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 缩放\n\n正文。');
  await ready(page);

  // **缩放触发 reclamp** ✓：没记过位置 ⇒⇒ 不写（曾把旧默认钉进会话 ⇒⇒ 修复 ✓）。
  await page.setViewportSize({width: 900, height: 600});
  await page.reload();
  const editorAgain = sourceEditor(page);
  await editorAgain.expectVisible();
  await ready(page);

  const viewport = page.viewportSize()!;
  const box = (await page.getByRole('toolbar', {name: '工具坞'}).boundingBox())!;
  expect(box.x + box.width).toBeGreaterThanOrEqual(viewport.width - 24);
  expect(box.y + box.height).toBeGreaterThan(viewport.height - 64);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 24);
});

test('坞：拖走后重载页面，位置不记忆、回到默认右下', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 位置不记忆\n\n正文。');
  await ready(page);

  const dock = page.getByRole('toolbar', {name: '工具坞'});
  const dial = dock.getByRole('button', {name: '回到顶部'});
  const dialBox = (await dial.boundingBox())!;
  const viewport = page.viewportSize()!;

  // **先拖到左半边的自由点** ✓：距缘都远 ⇒⇒ 自由停放 ✓（会话内位置生效 ✓）。
  await page.mouse.move(dialBox.x + dialBox.width / 2, dialBox.y + dialBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(viewport.width * 0.2, viewport.height * 0.6, {steps: 8});
  await page.mouse.up();

  const moved = (await dock.boundingBox())!;
  expect(moved.x + moved.width / 2).toBeLessThan(viewport.width / 2);

  // **重载** ✓：位置不持久化 ✓ 回到默认右下 ✓（用户裁决：刷新即回右下 ✓）。
  await page.reload();
  const editorAgain = sourceEditor(page);
  await editorAgain.expectVisible();
  await ready(page);
  const after = (await page.getByRole('toolbar', {name: '工具坞'}).boundingBox())!;
  expect(after.x + after.width).toBeGreaterThanOrEqual(viewport.width - 24);
  expect(after.y + after.height).toBeGreaterThan(viewport.height - 64);
  expect(after.y + after.height).toBeLessThanOrEqual(viewport.height - 24);
});
