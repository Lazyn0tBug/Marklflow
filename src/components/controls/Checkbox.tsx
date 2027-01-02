import * as React from 'react';
import {Check} from 'lucide-react';
import {Checkbox as CheckboxPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/**
 * **勾选框** ✓ ⇒⇒ **全仓唯一实现** ✓（2027-01-02 ✓）⇒⇒⇒④
 *
 * **为什么控件本体是 button 而不是原生 `<input>`** ✓——**这是正确实现，不是事后的补丁** ✓：
 * Windows WebView2 真机上「点 `<label>` 文字 ⇒⇒ 引擎隐式转发激活 `<input>`」这一环不可靠
 * （设置里的勾选框点文字选不中 ✓ 点框才行 ✓；业界同族可查：Chromium 与 Ladybird 的 label
 * 激活各有边缘 bug ✓ Tauri/WebView2 的无框窗输入另有吞噬族 ✓）⇒⇒ Radix 的 Checkbox
 * 底层是 `<button role="checkbox">` ✓ **整行就是控件本体** ✓ ⇒⇒ 点击、空格、读屏
 * （`aria-checked` ✓）全走 button 这条最耐磨的管线 ✓ ⇒⇒ "转发"这一环从此不存在 ✓ 无从失灵 ✓。
 *
 * **行结构** ✓：文字放进控件里 ✓ 不再包 `<label>` ✓ ⇒⇒ 可及名 = 行内文字 ✓ ⇒⇒
 * 读屏与 e2e 的 `getByRole('checkbox', {name})` 照旧 ✓。
 *
 * **出处**：shadcn/ui 的勾选框实现（MIT ✓）+ Radix 的行为（`role="checkbox"` ✓ 空格切换 ✓）⇒⇒
 * **行为留着 ✓ 样式换成应用自己的** ✓（`toggle.tsx` 同款纪律 ✓）⇒⇒⇒④
 * **许可**：见仓库根的 [第三方许可声明](../../../THIRD_PARTY_NOTICES.md) ✓。
 */
function Checkbox({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // **整行可点** ✓：flex 行 ✓ 文字是可及名 ✓ 焦点环与禁用态按应用令牌 ✓。
        'group/checkbox flex select-none items-center gap-2 rounded-lg text-xs text-ink outline-none',
        'cursor-pointer focus-visible:ring-2 focus-visible:ring-primary-ink/40',
        'disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {/* **勾选方块** ✓：选中填强调色 ✓ 白勾 ✓（品牌徽章同款配色 ✓）；`data-slot` 留给
          调用方做多行对齐微调 ✓（确认框 `[&_[data-slot='checkbox-box']]:mt-0.5` ✓）。 */}
      <span
        data-slot="checkbox-box"
        aria-hidden="true"
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded border border-edge-strong bg-surface transition-colors',
          'group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary group-data-[state=checked]:text-white',
        )}
      >
        <CheckboxPrimitive.Indicator>
          <Check className="h-3 w-3" strokeWidth={3} />
        </CheckboxPrimitive.Indicator>
      </span>
      {children}
    </CheckboxPrimitive.Root>
  );
}

export {Checkbox};
