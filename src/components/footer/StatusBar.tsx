/**
 * MarkFlow (墨流) 底部状态栏组件
 * 对应设计方案第 4.5.1 节
 * 展示草稿/保存状态、字符统计、行数、预估阅读时间及当前引擎模式
 */

import React from 'react';
import {Database, CheckCircle, Clock, Cpu, AlertTriangle, FileText, FolderOpen} from 'lucide-react';
import {
  DRAFT_STATUS_TEXTS,
  SYNC_STATUS_TEXTS,
  SYNC_FAILURE_HINT,
  SYNC_FAILURE_RETRY,
  RESOURCE_STATUS_TEXTS,
  resourceReasonText,
} from '../../application/messages';
import type {SyncStatus} from '../../application/workspace/documentFileContext';

/** 引用资源那一行的输入 ✓：与资产集 `latest` 的那一面同形 ✓（设计《本地资源支持》§9 ✓）。 */
export interface StatusBarResources {
  pending: string[];
  unavailable: {source: string; reason: string}[];
}

interface StatusBarProps {
  charCount: number;
  wordCount: number;
  lineCount: number;
  mathMode: 'mathml' | 'svg';
  revision: number;
  isDirty: boolean;
  /**
   * 同步维度 ✓（设计 §8.4 ✓）。
   *
   * **没有同步目标时是 'none'** ✓ ⇒⇒ **那一行不显示** ✓ ⇒⇒ 只剩草稿那一行 ✓。
   */
  syncStatus: SyncStatus;
  /**
   * **引用资源维度** ✓（设计《本地资源支持》§9 ✓、M6-2 / M6-3 ✓）。
   *
   * **没有未解析的引用时那一行不显示** ✓ ⇒⇒ 与同步行同一形 ✓ ⇒⇒ 计数是快照的派生量 ✓。
   */
  resources?: StatusBarResources | undefined;
  /**
   * **重试入口** ✓（设计 §8.6 ✓）。
   *
   * **失败是常驻状态** ✓ ⇒⇒ **给重试入口** ✓ ⇒⇒ 用户不必关掉页面重来 ✓。
   */
  onRetrySync?: (() => void) | undefined;
  /**
   * **取日志的入口** ✓（日志基座 §6.1 ✓）。
   *
   * **日志在应用当前目录下** ✓ ⇒⇒ 小工具的定位 ✓ ⇒⇒ 入口把那个目录打开 ✓ ⇒⇒⇒④
   */
  onOpenLogs?: (() => void) | undefined;
  /**
   * **分页预览的状态** ✓（2026-12-20 真机验收反馈 ✓）⇒⇒ 页数、更新中、失败、溢出诊断
   * **都住应用状态栏右区** ✓ ⇒⇒ 只在分页视图时由 App 给 ✓ ⇒⇒ 流式视图那一项不出现 ✓。
   */
  pagination?:
    | {
        state: 'pending' | 'error' | 'ready';
        total: number;
        error: string | undefined;
        overflow: readonly number[];
      }
    | undefined;
  /**
   * **关联本地目录的入口** ✓（设计《本地资源支持》增补"Web 端目录授权" ✓，2026-12-16）。
   *
   * **只在 Web + 有 FSA 时给** ✓（App 判 ✓）⇒⇒ 有待处理引用才可见 ✓ ⇒⇒ 点一次授权
   * ⇒⇒ 相对引用按桌面同一语义解析 ✓ ⇒⇒ 不给点了没用的按钮 ✓ ⇒⇒⇒④。
   */
  onGrantDirectory?: (() => void) | undefined;
}

/** **哪一处、为什么** ✓（§9 提示文案 ✓）：悬停给逐条明细 ✓，最多列八条 ✓。 */
function resourceDetail(resources: StatusBarResources): string {
  const lines = [
    ...resources.pending.map((source) => source + '：' + RESOURCE_STATUS_TEXTS.pendingHint),
    ...resources.unavailable.map((item) => item.source + '：' + resourceReasonText(item.reason)),
  ];
  return lines.length > 8 ? lines.slice(0, 8).join('\n') + '\n…' : lines.join('\n');
}

export const StatusBar: React.FC<StatusBarProps> = ({
  charCount,
  wordCount,
  lineCount,
  mathMode,
  revision,
  isDirty,
  syncStatus,
  resources,
  onRetrySync,
  onOpenLogs,
  onGrantDirectory,
  pagination,
}) => {
  const estimatedReadingMinutes = Math.max(Math.ceil(charCount / 400), 1);

  return (
    <footer className="h-9 bg-neutral-950 border-t border-neutral-800/80 px-3 flex items-center justify-between gap-3 overflow-hidden text-[0.6875rem] text-neutral-400 font-mono select-none shrink-0 no-print">
      {/*
       * **左侧那些状态在一行上** ✓ ⇒⇒ 每一项一行不折 ✓ ⇒⇒（工作台界面设计 §4 ✓）
       *
       * **为什么不能竖排** ✓ ⇒⇒ 这一栏只有 36px 高 ✓ ⇒⇒ 竖着放三行 ⇒⇒ 第三行被裁掉 ✓ ⇒⇒
       * ⇒⇒ "引用待处理"与"同步失败"正好是常驻状态 ⇒⇒ 裁掉的常是它们 ⇒⇒⇒④
       *
       * **窄窗按优先级省略次要项** ✓ ⇒⇒ **常驻说明**（本地缓存 ✓ 日志 ✓）先让位 ⇒⇒ 只剩图标 ✓ ⇒⇒
       * ⇒⇒ **状态**（引用 ✓ 同步 ✓ 草稿 ✓）永远看得见 ✓ ⇒⇒ 完整话在 `title` 里 ✓ ⇒⇒⇒④
       */}
      <div className="flex items-center gap-x-3 min-w-0 shrink whitespace-nowrap">
        {/* **常驻说明** ✓ ⇒⇒ 窄窗时先被省略 ✓ ⇒⇒ 让位的是它，不是状态 ✓ ⇒⇒⇒④ */}
        <div className="flex items-center gap-x-3 min-w-0 shrink overflow-hidden">
          <div className="flex items-center gap-1.5" title="草稿与文档缓存在这台设备上，不上传">
            <Database className="w-3 h-3 text-primary-ink shrink-0" />
            <span className="hidden sm:inline">本地缓存</span>
          </div>
          {onOpenLogs ? (
            // **取日志** ✓ ⇒⇒ 路径只在这里露 ✓ ⇒⇒ 记录里不写它 ✓ ⇒⇒⇒④
            <button
              type="button"
              onClick={onOpenLogs}
              className="mf-button flex items-center gap-1.5 text-neutral-400 hover:text-neutral-200 shrink-0"
              title="打开日志目录：日志就在应用当前目录下的 log 子目录"
            >
              <FileText className="w-3 h-3 text-primary-ink shrink-0" />
              <span className="hidden sm:inline">日志</span>
            </button>
          ) : null}
        </div>

        {/* **草稿那一项** ✓ ⇒⇒ 状态 ⇒⇒ 不省略 ✓ ⇒⇒（设计 §8.4 ✓）⇒⇒⇒④ */}
        <div className="flex items-center gap-1 shrink-0">
          {isDirty ? (
            <span className="text-amber-400">{DRAFT_STATUS_TEXTS.updated}</span>
          ) : (
            <span className="text-neutral-500 flex items-center gap-1">
              <CheckCircle className="w-3 h-3 text-primary-bright shrink-0" />
              {DRAFT_STATUS_TEXTS.saved}
            </span>
          )}
        </div>

        {resources && (resources.pending.length > 0 || resources.unavailable.length > 0) ? (
          /* **引用资源那一项** ✓ ⇒⇒ 与同步项同一形：常驻状态 ✓、不是一条通知 ✓（§9 ✓、M6-2 / M6-3 ✓）。 */
          <div className="flex items-center gap-1.5 shrink-0" title={resourceDetail(resources)}>
            {resources.pending.length > 0 ? (
              <span className="text-amber-400">
                ● 有 {resources.pending.length} {RESOURCE_STATUS_TEXTS.pending}
              </span>
            ) : null}
            {resources.unavailable.length > 0 ? (
              <span className="text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />有 {resources.unavailable.length}{' '}
                {RESOURCE_STATUS_TEXTS.unavailable}
              </span>
            ) : null}
            {resources.pending.length > 0 && onGrantDirectory ? (
              // **补授权入口** ✓：待处理时才出现 ✓ ⇒⇒ 一次手势换一条解析来源 ✓ ⇒⇒⇒④
              <button
                type="button"
                onClick={onGrantDirectory}
                className="mf-button flex items-center gap-1 text-neutral-400 hover:text-neutral-200 shrink-0"
                title="授权文档所在目录，读取相对引用的本地图片：点击选目录，或把文件夹直接拖进预览（Chrome/Edge 支持）"
              >
                <FolderOpen className="w-3 h-3 text-primary-ink shrink-0" />
                <span className="hidden lg:inline">关联本地目录</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {syncStatus !== 'none' && (
          /* **同步那一项** ✓ ⇒⇒ 状态 ⇒⇒ 不省略 ✓ ⇒⇒（设计 §8.4 ✓、§8.6 ✓）⇒⇒⇒④ */
          <div className="flex items-center gap-1 shrink-0">
            {syncStatus === 'synced' ? (
              <span className="text-primary-ink flex items-center gap-1">
                <CheckCircle className="w-3 h-3 shrink-0" />
                {SYNC_STATUS_TEXTS.synced}
              </span>
            ) : syncStatus === 'target-missing' ? (
              /* **目标不在了** ✓ ⇒⇒ **说清为什么保存灰着** ✓ ⇒⇒ **另存为是出路** ✓（§8.2 ✓）。
               * **这是读判断给的** ✓ ⇒⇒ **不是写失败推出来的** ✓ ⇒⇒ **不撒谎** ✓。 */
              <span className="text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {SYNC_STATUS_TEXTS['target-missing']}
              </span>
            ) : syncStatus === 'failed' ? (
              /* **失败是常驻状态** ✓ ⇒⇒ 它有自己那一句 ✓ ⇒⇒ **不是一条通知** ✓（§8.6 ✓）。
               * **说明草稿已在工作区、失败的是文件** ✓ ⇒⇒ **给重试入口** ✓。 */
              <span className="text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {SYNC_STATUS_TEXTS.failed}
                <span className="text-neutral-400">{SYNC_FAILURE_HINT}</span>
                {onRetrySync ? (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="mf-button underline text-neutral-300 hover:text-neutral-100"
                  >
                    {SYNC_FAILURE_RETRY}
                  </button>
                ) : null}
              </span>
            ) : (
              <span className="text-amber-400">● {SYNC_STATUS_TEXTS.unsynced}</span>
            )}
          </div>
        )}
      </div>

      {/* Center: Reading time */}
      <div className="hidden md:flex items-center gap-1 text-neutral-500">
        <Clock className="w-3 h-3" />
        <span>预估阅读 {estimatedReadingMinutes} 分钟</span>
      </div>

      {/* Right: Text Stats, Math Mode, Revision —— **每项一行不折** ✓ ⇒⇒ 窄窗时省略次要项，不竖排 ✓（设计 §4、§6 ✓）。 */}
      <div className="flex items-center gap-3 text-neutral-400 shrink-0">
        {pagination ? (
          // **分页那一项** ✓（2026-12-20 真机验收反馈 ✓）：与字符/词/行同一族（文档统计 ✓）
          // ⇒⇒ 钩子 `data-pagination-total` 只在就绪时出现 ✓（内容块上的 `data-page-count` 不挪 ✓）。
          <div
            className="flex items-center gap-1 whitespace-nowrap min-w-0"
            data-pagination-total={pagination.state === 'ready' ? pagination.total : undefined}
            title={
              pagination.state === 'pending'
                ? '排版更新中'
                : pagination.state === 'error'
                  ? '排版失败：' + (pagination.error ?? '')
                  : '共 ' +
                    pagination.total +
                    ' 页' +
                    (pagination.overflow.length
                      ? '（第 ' + pagination.overflow.join('、') + ' 页内容超出页框）'
                      : '')
            }
          >
            {pagination.state === 'pending' ? (
              <span className="text-amber-400">排版更新中</span>
            ) : pagination.state === 'error' ? (
              <span className="max-w-64 truncate text-red-400">排版失败：{pagination.error}</span>
            ) : (
              <>
                <span>共 {pagination.total} 页</span>
                {pagination.overflow.length ? (
                  <span className="text-amber-400">
                    第 {pagination.overflow.join('、')} 页内容超出页框
                  </span>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        <div
          className="flex items-center gap-1 whitespace-nowrap"
          title={`${charCount} 字符 · ${wordCount} 词 · ${lineCount} 行`}
        >
          <span>{charCount} 字符</span>
          <span className="text-neutral-600">·</span>
          <span>{wordCount} 词</span>
          <span className="text-neutral-600">·</span>
          <span>{lineCount} 行</span>
        </div>

        <div className="hidden sm:flex items-center gap-1 text-primary-ink whitespace-nowrap">
          <Cpu className="w-3 h-3" />
          <span>{mathMode === 'mathml' ? 'MathML 原生' : 'SVG 矢量'}</span>
        </div>

        <div className="hidden md:block text-neutral-500 font-mono whitespace-nowrap">
          Rev {revision} · UTF-8
        </div>
      </div>
    </footer>
  );
};
