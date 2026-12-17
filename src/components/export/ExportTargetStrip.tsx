import {useEffect, useRef} from 'react';
import {ChevronLeft, ChevronRight, type LucideIcon} from 'lucide-react';
import {Badge} from '../controls/badge';
import {ToggleGroup, ToggleGroupItem} from '../controls/toggle-group';
import type {ExportTarget} from '../../application/exports/exportFile';

/**
 * **导出目标的那一排** ✓ ⇒⇒ **横着** ✓ ⇒⇒ 目标多 ⇒⇒ 一行放不下 ⇒⇒ **它是一条能滚的轨** ✓ ⇒⇒
 *
 * **模型**：目标卡（图标 ✓ + 短名 ✓ + 选中点 ✓）⇒⇒ 一条轨（横向滚动 ✓ + 滚动吸附 ✓）⇒⇒ 两端的箭头 ✓ ⇒⇒
 * **关系**：轨上选中的那张 ⇒⇒ **下面那张详情卡**讲的就是它 ✓ ⇒⇒
 * **不变量**：**始终只有一个选中** ✓ ⇒⇒ 键盘上是**一组单选** ⇒⇒ 整组只占**一个** Tab 停靠点 ✓ ⇒⇒
 * **边界**：**不决定选谁** ✓ ⇒⇒ 它把选择**报上去** ✓ ⇒⇒ 选中谁由上层说了算 ✓ ⇒⇒
 */

/**
 * **轨上的卡键** ✓（2026-12-17 合并 ✓）：导出图与导出分页图并成一张卡 ⇒⇒ 卡键比目标多一个
 * `'image'` ⇒⇒ 上层把卡键翻成真正的目标（整篇一张 / 每页一张在详情卡里选 ✓）。
 */
export type TargetCardId = ExportTarget | 'image';

/** 轨上的一个目标 ✓ ⇒⇒ 短名在卡上 ✓ ⇒⇒ 全名在下面那张卡里 ✓ ⇒⇒ */
export interface ExportTargetChoice {
  id: TargetCardId;
  /** 卡上的短名 ✓ ⇒⇒ **卡上只有它** ✓ ⇒⇒ */
  short: string;
  /** 全名 ✓ ⇒⇒ 它是这张卡的无障碍名 ✓ ⇒⇒ */
  full: string;
  icon: LucideIcon;
  /** 角标 ✓ ⇒⇒ 有它 ⇒⇒ **卡的主内容不挪位** ✓ ⇒⇒ */
  badge?: string;
  /** 选不了 ✓ ⇒⇒ 理由由上层写出来 ✓ ⇒⇒ 这一层**不解释** ✓ ⇒⇒ */
  disabled?: boolean;
  /**
   * **选不了的理由** ⇒⇒ 上层写的话 ⇒⇒ 这一层只把它挂在**那张卡自己身上**（无障碍描述）⇒⇒⇒④
   * ⇒⇒ 理由跟着说的那张卡走 ⇒⇒ 不挂在轨外面 ⇒⇒ 选别的目标时不在眼前 ⇒⇒⇒④
   */
  disabledReason?: string;
}

/** 轨上的那些张卡 ✓ ⇒⇒ 位置**量出来** ✓ ⇒⇒ 不写死间距 ✓ ⇒⇒ */
function railCards(rail: HTMLElement): HTMLElement[] {
  return [...rail.querySelectorAll<HTMLElement>('[data-slot="toggle-group-item"]')];
}

export function ExportTargetStrip(props: {
  choices: readonly ExportTargetChoice[];
  value: TargetCardId;
  onChange: (value: TargetCardId) => void;
}): React.ReactElement {
  const railRef = useRef<HTMLDivElement>(null);
  /** **一次滚过一张卡** ✓ ⇒⇒ 方向键与箭头说的是同一件事 ✓ ⇒⇒ */
  const scroll = (direction: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    const cards = railCards(rail);
    if (!cards.length) return;
    const railBox = rail.getBoundingClientRect();
    const middle = railBox.left + rail.clientWidth / 2;
    // **当前正对着的那张** ✓ ⇒⇒ 量出来 ✓ ⇒⇒
    let index = 0;
    let nearest = Infinity;
    cards.forEach((card, position) => {
      const box = card.getBoundingClientRect();
      const distance = Math.abs(box.left + box.width / 2 - middle);
      if (distance < nearest) {
        nearest = distance;
        index = position;
      }
    });
    const next = cards[index + direction];
    if (!next) return;
    // **下一张摆到中间** ✓ ⇒⇒ 那是吸附点 ✓ ⇒⇒ 滚过去就停在那儿 ✓ ⇒⇒
    const box = next.getBoundingClientRect();
    const target =
      rail.scrollLeft + (box.left - railBox.left) + box.width / 2 - rail.clientWidth / 2;
    rail.scrollTo({
      left: Math.max(0, Math.min(target, rail.scrollWidth - rail.clientWidth)),
      behavior: 'smooth',
    });
  };
  /**
   * **选中的那张自己进视野** ✓ ⇒⇒ 轨上只露出一部分时 ⇒⇒ **选中的那个看得见** ✓ ⇒⇒
   *
   * **居中不是绝对的** ✓ ⇒⇒ **优先居中** ✓ ⇒⇒ 居中得了 ⇒⇒ 就居中 ✓ ⇒⇒
   * ⇒⇒ **末尾那张** ⇒⇒ 后面没有内容 ⇒⇒ 居中不成立 ⇒⇒ **改成完全显示** ✓ ⇒⇒
   * ⇒⇒ **它本就显示完全** ⇒⇒ 那也不必居中 ⇒⇒
   * ⇒⇒ 用**位置差**算 ⇒⇒ 不碰别的滚动容器 ⇒⇒ 弹窗那一列不会跟着动 ✓ ⇒⇒
   */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const selected = rail.querySelector<HTMLElement>(
      '[data-slot="toggle-group-item"][data-state="on"]',
    );
    if (!selected) return;
    const railBox = rail.getBoundingClientRect();
    const cardBox = selected.getBoundingClientRect();
    const max = rail.scrollWidth - rail.clientWidth;
    // **优先居中** ✓ ⇒⇒
    const center =
      rail.scrollLeft + (cardBox.left - railBox.left) - (rail.clientWidth - cardBox.width) / 2;
    // **夹到两头 ⇒⇒ 居中不成立** ⇒⇒ 那就**贴着边显示** ⇒⇒ 它也就显示完全了 ✓ ⇒⇒
    const target = Math.max(0, Math.min(center, max));
    if (Math.abs(target - rail.scrollLeft) < 1) return;
    rail.scrollBy({left: target - rail.scrollLeft, behavior: 'smooth'});
  }, [props.value]);
  return (
    <div className="flex items-stretch gap-2">
      {/* **箭头与卡等高** ✓ ⇒⇒ 它是这条轨的一部分 ✓ ⇒⇒ */}
      <button
        type="button"
        aria-label="向前查看目标"
        onClick={() => scroll(-1)}
        className="mf-button flex w-7 shrink-0 items-center justify-center self-stretch rounded-lg border border-neutral-800 bg-neutral-900/60 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      {/*
       * **单选组** ✓ ⇒⇒ 角色是 radiogroup ✓ ⇒⇒ 整组只占一个 Tab 停靠点 ✓ ⇒⇒
       * **它也是那条轨** ✓ ⇒⇒ 目标多了 ⇒⇒ 轨滚一下就够 ✓ ⇒⇒ 不用重排 ✓ ⇒⇒
       */}
      <div
        ref={railRef}
        data-export-target-rail
        className="min-w-0 flex-1 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none]"
      >
        <ToggleGroup
          type="single"
          value={props.value}
          onValueChange={(next) => {
            // **点已选中的那张** ⇒⇒ 那是"取消选择" ⇒⇒ **单选组不许没有选中项** ⇒⇒
            if (next) props.onChange(next as TargetCardId);
          }}
          aria-label="导出目标格式"
        >
          {props.choices.map((choice) => (
            <ToggleGroupItem
              aria-describedby={
                choice.disabled && choice.disabledReason
                  ? `export-target-reason-${choice.id}`
                  : undefined
              }
              key={choice.id}
              value={choice.id}
              disabled={choice.disabled}
              // **焦点落到哪张卡 ⇒⇒ 哪张卡就是选中的** ✓ ⇒⇒ 这是单选组该有的样子 ✓ ⇒⇒
              onFocus={() => props.onChange(choice.id)}
              aria-label={choice.badge ? `${choice.full}（${choice.badge}）` : choice.full}
              className="group/target relative h-[3.75rem] shrink-0 snap-center items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900/70 px-3 text-left text-[0.8125rem] text-neutral-300 transition-colors hover:border-neutral-600 hover:bg-neutral-800/80 focus-visible:border-primary-ink focus-visible:ring-2 focus-visible:ring-primary-ink/40 disabled:pointer-events-none disabled:opacity-45 data-[state=on]:border-primary-bright/80 data-[state=on]:bg-primary-bright/10 data-[state=on]:text-neutral-100"
            >
              <choice.icon
                className="size-4 shrink-0 text-neutral-500 group-data-[state=on]/target:text-primary-ink-highlight"
                aria-hidden="true"
              />
              <span className="truncate">{choice.short}</span>
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full border border-neutral-600 group-data-[state=on]/target:border-primary-ink group-data-[state=on]/target:bg-primary-ink"
              />
              {choice.disabled && choice.disabledReason ? (
                <span id={`export-target-reason-${choice.id}`} className="sr-only">
                  {choice.disabledReason}
                </span>
              ) : null}
              {choice.badge ? (
                // **角标是浮在卡上的** ✓ ⇒⇒ 有没有它 ⇒⇒ **卡的主内容一样** ✓ ⇒⇒
                <Badge className="absolute right-1.5 top-1 h-4 px-1.5">{choice.badge}</Badge>
              ) : null}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <button
        type="button"
        aria-label="向后查看目标"
        onClick={() => scroll(1)}
        className="mf-button flex w-7 shrink-0 items-center justify-center self-stretch rounded-lg border border-neutral-800 bg-neutral-900/60 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
