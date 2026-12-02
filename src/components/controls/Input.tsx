import * as React from 'react';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '../../lib/utils';

/**
 * **输入框** ✓ ⇒ ⇒ 应用里唯一的那个输入框 ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：一个单行输入 ✓ ⇒ ⇒ 变体只管**高矮** ✓ ⇒ ⇒ ⇒④
 * **边界**：原生那个 `size` 属性**让给变体** ✓ ⇒ ⇒ 免得两个意思撞在一个名字上 ✓ ⇒ ⇒ ⇒④
 * **不变量**：**焦点看得见** ✓ ⇒ ⇒ 边用强调色 ✓ ⇒ ⇒ 与按钮那一条一致 ✓ ⇒ ⇒ ⇒④
 * **边界**：**不猜它是什么** ✓ ⇒ ⇒ 标签与错误文案由调用方给 ✓ ⇒ ⇒ ⇒④
 */
const inputVariants = cva(
  'w-full rounded-lg border border-neutral-700/80 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 transition-colors outline-none placeholder:text-neutral-500 focus:border-primary-bright focus:ring-2 focus:ring-primary-ink/40 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-red-900/70',
  {
    variants: {
      size: {
        md: 'px-3 py-2 text-sm',
        sm: 'px-2 py-1.5 text-xs',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  },
);

function Input({
  className,
  size,
  type = 'text',
  ...props
}: Omit<React.ComponentProps<'input'>, 'size'> & VariantProps<typeof inputVariants>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputVariants({size, className}))}
      {...props}
    />
  );
}

export {Input, inputVariants};
