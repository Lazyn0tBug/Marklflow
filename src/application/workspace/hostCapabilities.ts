/**
 * 宿主能力契约（纯应用层，无 DOM / 平台依赖，可供 Worker 与单测直接消费）。
 *
 * 模型：将运行形态（桌面壳 / 浏览器）与浏览器特性探测结果收口为声明式能力位，
 * 让 `App.tsx` 与命令层按能力决定入口与行为，不再散落 `if (desktop)` 平台分支。
 */

export interface HostCapabilities {
  /** 是否支持本地文件绑定与写回（决定保存按钮可用性与 Ctrl+S 是否走写回）。 */
  readonly supportsDiskWriteBack: boolean;
  /** 是否提供原生文件打开对话框入口。 */
  readonly supportsNativeOpen: boolean;
  /** 是否监听桌面端操作系统级文件拖放事件。 */
  readonly supportsNativeDrop: boolean;
  /** 是否由浏览器目录授权机制承接相对本地资源解析（启动恢复与绑定）。 */
  readonly supportsDirectoryGrants: boolean;
  /** 是否允许把文件夹拖进预览区完成目录授权。 */
  readonly supportsDirectoryDrop: boolean;
  /** 是否可向用户展示交互式目录授权选择器入口（需同时支持目录授权与选择器 API）。 */
  readonly canPickDirectoryGrant: boolean;
  /** 是否支持把文件移入系统回收站（删除文档的可选项；仅原生实现承接，Web 端灰掉并说明）。 */
  readonly supportsTrash: boolean;
}

export interface HostCapabilityInputs {
  readonly desktop: boolean;
  readonly directoryGrantPickerAvailable: boolean;
}

/**
 * 由运行形态与浏览器能力探测结果派生统一的宿主能力快照。
 * 纯函数：调用方在运行态变化时重新派生，不引入第二份状态源。
 */
export function resolveHostCapabilities(input: HostCapabilityInputs): HostCapabilities {
  const {desktop, directoryGrantPickerAvailable} = input;
  const supportsDirectoryGrants = !desktop;
  return {
    supportsDiskWriteBack: desktop,
    supportsNativeOpen: desktop,
    supportsNativeDrop: desktop,
    supportsDirectoryGrants,
    supportsDirectoryDrop: supportsDirectoryGrants,
    canPickDirectoryGrant: supportsDirectoryGrants && directoryGrantPickerAvailable,
    supportsTrash: desktop,
  };
}
