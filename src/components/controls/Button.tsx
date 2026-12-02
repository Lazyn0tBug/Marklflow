import * as React from 'react';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '../../lib/utils';

/**
 * **按钮** ✓ ⇒ ⇒ 应用里唯一的那个按钮 ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：一枚按钮 ✓ ⇒ ⇒ 变体管**底色与字色** ✓ ⇒ ⇒ 尺寸管**内边距** ✓ ⇒ ⇒ ⇒④
 * **不变量**：**三态只有一个出处** ✓ ⇒ ⇒ 悬停 ✓ 焦点 ✓ 禁用 ✓ ⇒ ⇒ ⇒④
 * **焦点**：焦点环用强调墨 ✓ ⇒ ⇒ 与「焦点和当前选中强调」同一条 ✓ ⇒ ⇒ ⇒④
 * **边界**：**不决定做什么** ✓ ⇒ ⇒ 动作由调用方给 ✓ ⇒ ⇒ ⇒④
 */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-xs font-medium transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        // **主操作** ✓ ⇒ ⇒ 一屏里只有一个 ✓ ⇒ ⇒ ⇒④
        primary:
          'bg-primary text-white shadow-md shadow-primary-surface-deep/30 hover:bg-primary-bright',
        // **次要** ✓ ⇒ ⇒ 中性底 ✓ ⇒ ⇒ ⇒④
        secondary: 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700',
        // **描边** ✓ ⇒ ⇒ 同一组里挨着的那个 ✓ ⇒ ⇒ ⇒④
        outline: 'border border-neutral-700 text-neutral-200 hover:bg-neutral-800',
        // **破坏性** ✓ ⇒ ⇒ 删掉与覆盖 ✓ ⇒ ⇒ ⇒④
        danger: 'border border-red-900/70 bg-red-950/40 text-red-200 hover:bg-red-900/40',
        // **无底** ✓ ⇒ ⇒ 图标按钮 ✓ ⇒ ⇒ ⇒④
        ghost: 'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100',
      },
      size: {
        sm: 'px-3 py-2',
        md: 'px-4 py-2',
        lg: 'px-5 py-2',
        icon: 'size-8',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  },
);

function Button({
  className,
  variant,
  size,
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(buttonVariants({variant, size, className}))}
      {...props}
    />
  );
}

export {Button, buttonVariants};
