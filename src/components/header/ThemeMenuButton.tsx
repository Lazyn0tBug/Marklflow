import React, {useEffect, useRef, useState} from 'react';
import {Check, Monitor, Moon, Sun} from 'lucide-react';
import type {
  ResolvedColorScheme,
  ThemeMode,
  ThemePreference,
  UiThemeDefinition,
} from '@/src/application/theme/types';

/**
 * 顶栏工作界面主题小弹层按钮（§8G T2）。
 *
 * - 支持 `浅色 / 深色 / 跟随系统` 三态切换，仅作用于工作界面，不改变文档预览纸面。
 * - 当注册表中存在多个独立色系表时自动呈现色系选择区，便于后续多主题管理零改动扩展。
 */

export interface ThemeMenuButtonProps {
  preference: ThemePreference;
  resolvedColorScheme: ResolvedColorScheme;
  themes: readonly UiThemeDefinition[];
  onChange: (next: ThemePreference) => void;
}

const MODE_OPTIONS: readonly {
  readonly mode: ThemeMode;
  readonly label: string;
}[] = [
  {mode: 'light', label: '浅色'},
  {mode: 'dark', label: '深色'},
  {mode: 'system', label: '跟随系统'},
];

function modeSummary(mode: ThemeMode, resolved: ResolvedColorScheme): string {
  if (mode === 'light') return '浅色';
  if (mode === 'dark') return '深色';
  return `跟随系统（当前${resolved === 'dark' ? '深色' : '浅色'}）`;
}

export const ThemeMenuButton: React.FC<ThemeMenuButtonProps> = ({
  preference,
  resolvedColorScheme,
  themes,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectMode = (mode: ThemeMode) => {
    onChange({mode, themeId: preference.themeId});
    setOpen(false);
  };

  const selectThemeId = (themeId: string) => {
    onChange({mode: preference.mode, themeId});
    setOpen(false);
  };

  const renderTriggerIcon = () => {
    if (preference.mode === 'system') return <Monitor className="w-4 h-4 text-primary-ink" />;
    if (preference.mode === 'dark') return <Moon className="w-4 h-4 text-primary-ink" />;
    return <Sun className="w-4 h-4 text-warning-ink" />;
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="界面主题"
        title={`工作界面主题：${modeSummary(preference.mode, resolvedColorScheme)}`}
        className="mf-button p-1.5 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-hover text-ink-muted hover:text-ink transition-colors cursor-pointer"
      >
        {renderTriggerIcon()}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="工作界面主题"
          className="absolute right-0 top-full mt-1.5 z-50 w-44 rounded-lg border border-edge-strong bg-surface-elevated py-1.5 text-ink shadow-xl"
        >
          <div className="px-3 py-1 text-[0.6875rem] font-medium text-ink-subtle">工作界面外观</div>
          {MODE_OPTIONS.map((option) => {
            const active = preference.mode === option.mode;
            return (
              <button
                key={option.mode}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => selectMode(option.mode)}
                className={`mf-button flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary-surface-deep text-primary-ink-highlight font-medium'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2">
                  {option.mode === 'light' ? (
                    <Sun className="w-3.5 h-3.5 shrink-0" />
                  ) : option.mode === 'dark' ? (
                    <Moon className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{option.label}</span>
                  {option.mode === 'system' ? (
                    <span className="text-[0.625rem] text-ink-subtle">
                      ({resolvedColorScheme === 'dark' ? '深' : '浅'})
                    </span>
                  ) : null}
                </span>
                {active ? <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" /> : null}
              </button>
            );
          })}

          {themes.length > 1 ? (
            <>
              <div className="my-1.5 border-t border-edge" />
              <div className="px-3 py-1 text-[0.6875rem] font-medium text-ink-subtle">界面色系</div>
              {themes.map((theme) => {
                const active = preference.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => selectThemeId(theme.id)}
                    className={`mf-button flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-surface-deep text-primary-ink-highlight font-medium'
                        : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{theme.label}</span>
                    {active ? <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" /> : null}
                  </button>
                );
              })}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
