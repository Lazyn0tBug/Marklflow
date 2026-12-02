import * as React from 'react';
import {type VariantProps} from 'class-variance-authority';
import {cn} from '../../lib/utils';
import {ToggleGroup as ToggleGroupPrimitive} from 'radix-ui';

import {toggleVariants} from './toggle';

/**
 * **单选组** ✓ ⇒ ⇒ **一组里只选中一个** ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：一枚组 ✓ ⇒ ⇒ 组里几枚开关 ✓ ⇒ ⇒ 选中态由组给 ✓ ⇒ ⇒ ⇒④
 * **不变量**：**整组只占一个 Tab 停靠点** ✓ ⇒ ⇒ 方向键在组内换选 ✓ ⇒ ⇒ ⇒④
 * **出处**：shadcn/ui 的组实现（MIT ✓）+ Radix 的行为（`role="radiogroup"` ✓ `role="radio"` ✓ `aria-checked` ✓）⇒ ⇒ **行为留着 ✓ 样式换成应用自己的** ✓ ⇒ ⇒ ⇒④
 * **许可**：见仓库根的 [第三方许可声明](../../../THIRD_PARTY_NOTICES.md) ✓ ⇒ ⇒ ⇒④
 */

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: 'horizontal' | 'vertical';
  }
>({
  size: 'default',
  variant: 'default',
  spacing: 2,
  orientation: 'horizontal',
});

function ToggleGroup({
  className,
  variant,
  size,
  spacing = 2,
  orientation = 'horizontal',
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: 'horizontal' | 'vertical';
  }) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      data-orientation={orientation}
      style={{'--gap': spacing} as React.CSSProperties}
      className={cn(
        'group/toggle-group flex w-fit flex-row items-center gap-2 rounded-lg data-vertical:flex-col data-vertical:items-stretch',
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{variant, size, spacing, orientation}}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({
  className,
  children,
  variant = 'default',
  size = 'default',
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext);

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      className={cn(
        'shrink-0 focus:z-10 focus-visible:z-10',
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        className,
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  );
}

export {ToggleGroup, ToggleGroupItem};
