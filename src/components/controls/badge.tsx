import * as React from 'react';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '../../lib/utils';
import {Slot} from 'radix-ui';

/**
 * **角标** ✓ ⇒ ⇒ 贴在某个控件角上的那一小块 ✓ ⇒ ⇒ **它不占位** ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：一块小底 + 一行小字 ✓ ⇒ ⇒ 变体只管**底色与字色** ✓ ⇒ ⇒ ⇒④
 * **不变量**：**角标不推着别的东西挪位** ✓ ⇒ ⇒ 要浮就浮（`absolute` ✓）⇒ ⇒ ⇒④
 * **出处**：shadcn/ui 的角标实现（MIT ✓）⇒ ⇒ **行为留着 ✓ 样式换成应用自己的** ✓ ⇒ ⇒ ⇒④
 * **许可**：见仓库根的 [第三方许可声明](../../../THIRD_PARTY_NOTICES.md) ✓ ⇒ ⇒ ⇒④
 */
const badgeVariants = cva(
  'group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 rounded-full border border-transparent px-2 py-0.5 font-mono text-[0.625rem] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        // **强调** ✓ ⇒ ⇒ 青绿那个家族 ✓ ⇒ ⇒ ⇒④
        primary: 'bg-primary-surface/70 text-primary-ink-hover',
        // **中性** ✓ ⇒ ⇒ 工具条与状态栏那种不抢戏的 ✓ ⇒ ⇒ ⇒④
        neutral: 'bg-neutral-800 text-neutral-300',
      },
    },
    defaultVariants: {
      variant: 'primary',
    },
  },
);

function Badge({
  className,
  variant = 'primary',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & {asChild?: boolean}) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({variant}), className)}
      {...props}
    />
  );
}

export {Badge, badgeVariants};
