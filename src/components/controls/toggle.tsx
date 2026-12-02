import * as React from 'react';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '../../lib/utils';
import {Toggle as TogglePrimitive} from 'radix-ui';

/**
 * **双态开关** ✓ ⇒ ⇒ 它是**单选组的一枚** ✓ ⇒ ⇒ 选中即"开着" ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：一枚按钮 ✓ ⇒ ⇒ 两种态（开 ✓ 关 ✓）⇒ ⇒ ⇒④
 * **不变量**：**焦点环看得见** ✓ ⇒ ⇒ 用强调墨 ✓ ⇒ ⇒ ⇒④
 * **出处**：shadcn/ui 的开关实现（MIT ✓）+ Radix 的行为（`role="radio"` ✓ `aria-checked` ✓ 漫游焦点 ✓）⇒ ⇒ **行为留着 ✓ 样式换成应用自己的** ✓ ⇒ ⇒ ⇒④
 * **许可**：见仓库根的 [第三方许可声明](../../../THIRD_PARTY_NOTICES.md) ✓ ⇒ ⇒ ⇒④
 */
const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors outline-none hover:bg-neutral-800 hover:text-neutral-100 focus-visible:border-primary-ink focus-visible:ring-2 focus-visible:ring-primary-ink/40 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-primary/10 data-[state=on]:text-neutral-100 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'border border-neutral-800 bg-transparent',
      },
      size: {
        default: 'h-8 min-w-8 px-2.5',
        sm: 'h-7 min-w-7 rounded-lg px-2.5 text-[0.8rem] [&_svg:not([class*="size-"])]:size-3.5',
        lg: 'h-9 min-w-9 px-2.5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Toggle({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({variant, size, className}))}
      {...props}
    />
  );
}

export {Toggle, toggleVariants};
