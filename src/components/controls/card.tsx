import * as React from 'react';
import {cn} from '../../lib/utils';

/**
 * **卡片** ✓ ⇒ ⇒ 一块带边框的底 ✓ ⇒ ⇒ 里面放一组东西 ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：底（边框 ✓ 圆角 ✓ 内边距 ✓）⇒ ⇒ 头（标题 ✓ 说明 ✓）⇒ ⇒ 内容 ✓ ⇒ ⇒ ⇒④
 * **不变量**：**卡片自己不定高** ✓ ⇒ ⇒ 要定高由调用方说 ✓ ⇒ ⇒ ⇒④
 * **出处**：shadcn/ui 的卡片实现（MIT ✓）⇒ ⇒ **结构留着 ✓ 样式换成应用自己的** ✓ ⇒ ⇒ ⇒④
 * **许可**：见仓库根的 [第三方许可声明](../../../THIRD_PARTY_NOTICES.md) ✓ ⇒ ⇒ ⇒④
 */
function Card({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<'div'> & {size?: 'default' | 'sm'}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        'group/card flex flex-col gap-4 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 text-sm text-neutral-100',
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({className, ...props}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn('group/card-header grid auto-rows-min items-start gap-1', className)}
      {...props}
    />
  );
}

function CardTitle({className, ...props}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-title"
      className={cn('text-base leading-snug font-medium', className)}
      {...props}
    />
  );
}

function CardDescription({className, ...props}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-description"
      className={cn('text-sm leading-relaxed text-neutral-400', className)}
      {...props}
    />
  );
}

function CardAction({className, ...props}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-action"
      className={cn('col-start-2 row-span-2 row-start-1 self-start justify-self-end', className)}
      {...props}
    />
  );
}

function CardContent({className, ...props}: React.ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn(className)} {...props} />;
}

function CardFooter({className, ...props}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        'flex items-center rounded-b-xl border-t border-neutral-800 bg-neutral-950/40 p-4',
        className,
      )}
      {...props}
    />
  );
}

export {Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent};
