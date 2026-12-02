import {useRef} from 'react';
import {ChevronLeft, ChevronRight, type LucideIcon} from 'lucide-react';
import {Badge} from '../ui/badge';
import {ToggleGroup, ToggleGroupItem} from '../ui/toggle-group';
import type {ExportTarget} from '../../application/exports/exportFile';

/**
 * **导出目标的那一排** ✓ ⇒ ⇒ **横着** ✓ ⇒ ⇒ 六个目标 ⇒ ⇒ 一行放不下 ⇒ ⇒ **它是一条能滚的轨** ✓ ⇒ ⇒ ⇒⇒
 *
 * **模型**：目标卡（图标 ✓ + 短名 ✓ + 选中点 ✓）⇒ ⇒ 一条轨（横向滚动 ✓ + 滚动吸附 ✓）⇒ ⇒ 两端的箭头 ✓ ⇒⇒
 * **关系**：轨上选中的那张 ⇒ ⇒ **下面那张详情卡**讲的就是它 ✓ ⇒ ⇒ ⇒⇒
 * **不变量**：**始终只有一个选中** ✓ ⇒ ⇒ 键盘上是**一组单选** ⇒ ⇒ 整组只占**一个** Tab 停靠点 ✓ ⇒ ⇒ ⇒⇒
 * **边界**：**不决定选谁** ✓ ⇒ ⇒ 它把选择**报上去** ✓ ⇒ ⇒ 选中谁由上层说了算 ✓ ⇒ ⇒ ⇒⇒
 */

/** 轨上的一个目标 ✓ ⇒ ⇒ 短名在卡上 ✓ ⇒ ⇒ 全名在下面那张卡里 ✓ ⇒ ⇒ ⇒⇒ */
export interface ExportTargetChoice {
  id: ExportTarget;
  /** 卡上的短名 ✓ ⇒ ⇒ **卡上只有它** ✓ ⇒ ⇒ ⇒⇒ */
  short: string;
  /** 全名 ✓ ⇒ ⇒ 它是这张卡的无障碍名 ✓ ⇒ ⇒ ⇒⇒ */
  full: string;
  icon: LucideIcon;
  /** 角标 ✓ ⇒ ⇒ 有它 ⇒ ⇒ **卡的主内容不挪位** ✓ ⇒ ⇒ ⇒⇒ */
  badge?: string;
  /** 选不了 ✓ ⇒ ⇒ 理由由上层写出来 ✓ ⇒ ⇒ 这一层**不解释** ✓ ⇒ ⇒ ⇒⇒ */
  disabled?: boolean;
}

/** 卡与卡之间的那道缝 ✓ ⇒ ⇒ 箭头一次滚过一张卡 ✓ ⇒ ⇒ ⇒⇒ */
const GAP = 8;

/** 卡的宽 ✓ ⇒ ⇒ **上面那排与下面那张卡的宽度比不到 1:3** ✓ ⇒ ⇒ 卡看着还像按钮 ✓ ⇒ ⇒ ⇒⇒ */
const CARD_WIDTH = 'w-[9.625rem]';

export function ExportTargetStrip(props: {
  choices: readonly ExportTargetChoice[];
  value: ExportTarget;
  onChange: (value: ExportTarget) => void;
}): React.ReactElement {
  const railRef = useRef<HTMLDivElement>(null);
  /** **一次滚过一张卡** ✓ ⇒ ⇒ 方向键与箭头说的是同一件事 ✓ ⇒ ⇒ ⇒⇒ */
  const scroll = (direction: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    const card = rail.querySelector<HTMLElement>('[data-slot="toggle-group-item"]');
    rail.scrollBy({left: direction * ((card?.offsetWidth ?? 144) + GAP), behavior: 'smooth'});
  };
  return (
    <div className="flex items-stretch gap-2">
      <button
        type="button"
        aria-label="向前查看目标"
        onClick={() => scroll(-1)}
        className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-900/60 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      {/*
       * **单选组** ✓ ⇒ ⇒ 角色是 radiogroup ✓ ⇒ ⇒ 整组只占一个 Tab 停靠点 ✓ ⇒ ⇒ ⇒⇒
       * **它也是那条轨** ✓ ⇒ ⇒ 目标多了 ⇒ ⇒ 轨滚一下就够 ✓ ⇒ ⇒ 不用重排 ✓ ⇒ ⇒ ⇒⇒
       */}
      <div
        ref={railRef}
        className="min-w-0 flex-1 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none]"
      >
        <ToggleGroup
          type="single"
          value={props.value}
          onValueChange={(next) => {
            // **点已选中的那张** ⇒ ⇒ 那是"取消选择" ⇒ ⇒ **单选组不许没有选中项** ⇒ ⇒ ⇒⇒
            if (next) props.onChange(next as ExportTarget);
          }}
          aria-label="导出目标格式"
        >
          {props.choices.map((choice) => (
            <ToggleGroupItem
              key={choice.id}
              value={choice.id}
              disabled={choice.disabled}
              // **焦点落到哪张卡 ⇒ ⇒ 哪张卡就是选中的** ✓ ⇒ ⇒ 这是单选组该有的样子 ✓ ⇒ ⇒ ⇒⇒
              onFocus={() => props.onChange(choice.id)}
              aria-label={choice.badge ? `${choice.full}（${choice.badge}）` : choice.full}
              className={`group/target relative grid ${CARD_WIDTH} h-[3.75rem] shrink-0 snap-start grid-cols-[auto_1fr_auto] items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900/70 px-3 text-left text-[0.8125rem] text-neutral-300 transition-colors hover:border-neutral-600 hover:bg-neutral-800/80 focus-visible:border-teal-400 focus-visible:ring-2 focus-visible:ring-teal-400/40 disabled:pointer-events-none disabled:opacity-45 data-[state=on]:border-teal-500/80 data-[state=on]:bg-teal-500/10 data-[state=on]:text-neutral-100`}
            >
              <choice.icon
                className="size-4 shrink-0 text-neutral-500 group-data-[state=on]/target:text-teal-300"
                aria-hidden="true"
              />
              <span className="truncate">{choice.short}</span>
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full border border-neutral-600 group-data-[state=on]/target:border-teal-400 group-data-[state=on]/target:bg-teal-400"
              />
              {choice.badge ? (
                // **角标是浮在卡上的** ✓ ⇒ ⇒ 有没有它 ⇒ ⇒ **卡的主内容一样** ✓ ⇒ ⇒ ⇒⇒
                <Badge className="absolute right-1.5 top-1 h-4 rounded-full bg-teal-900/70 px-1.5 text-[0.625rem] text-teal-300">
                  {choice.badge}
                </Badge>
              ) : null}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <button
        type="button"
        aria-label="向后查看目标"
        onClick={() => scroll(1)}
        className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-900/60 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
