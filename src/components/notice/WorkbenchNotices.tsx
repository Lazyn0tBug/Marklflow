import type {ReactNode} from 'react';

/**
 * **工作台的顶条通知** ✓：等待中那一条 ✓ 与恢复/错误那一面 ✓（通知面 §13.2 ✓）。
 *
 * **多条并存** ✓：后一条不盖掉前一条 ✓ 各自可关 ✓
 * ⇒⇒ "谁先来谁显示"的那条 `||` 短路病不在这里 ✓（三个状态各走各的 ✓）。
 *
 * **App 传事实与回调** ✓：渲染与样式归这里 ✓ 命令（下载备份/清除提示）留在 App ✓
 * ⇒⇒ 失败上报的分类也是 App 的接线 ✓ 组件不认识 `reportAsync` ✓。
 *
 * **语义角色不省** ✓：等待是 `role="status"`（不打断 ✓）✓
 * 恢复面是 `role="alert"`（要人决定 ✓）⇓ 两类严重度不混一个角色 ✓。
 */
export interface WorkbenchNoticesProps {
  /** 排队等待中的那条命令 ✓（§13.2 ✓ 显示成"等待中：另存为" ✓ 不是错误 ✓）。 */
  readonly waiting?: string | undefined;
  /** 启动读库的报错 ✓。 */
  readonly loadError: string;
  /** 动作失败那一行的现文 ✓。 */
  readonly actionError: string;
  /** 结构不兼容记录的逐条警告 ✓。 */
  readonly storageWarnings: readonly string[];
  /** 损坏或不支持的存储记录数 ✓（>0 才提示 ✓）。 */
  readonly recoveryCount: number;
  /** 下载恢复备份 ✓（App 的命令 ✓）。 */
  readonly onDownloadRecovery: () => void;
  /** 已备份并清除提示 ✓（App 的命令 ✓）。 */
  readonly onClearRecoveries: () => void;
}

export function WorkbenchNotices(props: WorkbenchNoticesProps): ReactNode {
  const hasRecoveryFace =
    props.loadError !== '' ||
    props.actionError !== '' ||
    props.storageWarnings.length > 0 ||
    props.recoveryCount > 0;
  return (
    <>
      {props.waiting ? (
        <p role="status" className="px-4 py-2 text-sm text-ink-muted">
          等待中：{props.waiting}
        </p>
      ) : null}
      {hasRecoveryFace ? (
        <aside
          role="alert"
          className="text-sm bg-warning-surface text-warning-ink border-b border-warning-edge"
        >
          {props.actionError !== '' && <p className="px-4 py-2">{props.actionError}</p>}
          {props.loadError !== '' && <p className="px-4 py-2">{props.loadError}</p>}
          {props.storageWarnings.length > 0 && (
            <p className="px-4 py-2">{props.storageWarnings.join('；')}</p>
          )}
          {props.recoveryCount > 0 && (
            <p className="px-4 py-2">
              发现 {props.recoveryCount} 项损坏或不支持的存储记录，原始数据已保留。
            </p>
          )}
          {(props.recoveryCount > 0 || props.loadError !== '') && (
            <p className="px-4 pb-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                className="mf-button underline"
                onClick={props.onDownloadRecovery}
              >
                下载恢复备份
              </button>
              {props.recoveryCount > 0 && (
                <button
                  type="button"
                  className="mf-button underline"
                  onClick={props.onClearRecoveries}
                >
                  已备份并清除提示
                </button>
              )}
            </p>
          )}
        </aside>
      ) : null}
    </>
  );
}
