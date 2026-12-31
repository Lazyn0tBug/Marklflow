/**
 * 应用消息：类别词表、报告的形状、文案，以及端口接口。
 *
 * **一处事实** ✓：原生侧的失败码与应用侧的失败码在同一张表里 ✓（见
 * [本地文档支持设计](../docs/design/workbench-and-document-2026-12-20.md) §9 与
 * [日志基座设计](../docs/design/output-delivery-observability-2026-12-20.md) §5.2 ✓）⇒⇒
 * 原生侧的码由 Rust 给出、与这里**必须同步** ✓（已有的"两处必须同步改"约定 ✓）
 * ⇒⇒ **这次同步由检查兜住** ✓：`scripts/check-message-vocabulary.ts` ✓
 * ⇒⇒ 两侧对不上就红 ✓ ⇒⇒ 词表不会烂掉 ✓。
 *
 * **成功不是失败** ⇒⇒ 成功不在这张表里 ✓（成功的分流由回执与 result 枚举承载 ✓）。
 *
 * **状态那一维的文案也在这里** ✓ ⇒⇒ 界面不自己拼句子 ✓ ⇒⇒ 一处改，处处改 ✓。
 */

import type {SyncStatus} from './workspace/documentFileContext';
import type {SyncFeedbackKind} from './workspace/syncFeedback';
import type {CloseTabReason} from './workspace/closeTab';
import {formatBytes} from './limits';
import type {ExportFormat, ResourceReadReason} from '@marklflow/engine/model';

export {formatBytes};

/**
 * 消息类别（封闭）✓：**页面侧与应用侧共用这一份** ✓。
 *
 * **一族一种拼写** ✓：全是 kebab ✓ ⇒⇒ 同一个字段里不会混着两种写法 ✓
 * ⇒⇒ 线上名字只有一处事实 ✓（Rust 侧的同一个枚举 ✓，
 * 见 [日志基座设计](../../docs/design/output-delivery-observability-2026-12-20.md) §5.2 ✓）。
 *
 * **四族** ✓：
 * - **通道类** ✓：页面到原生的**通道自己**的问题 ✓（基座原有 ✓，探针在用 ✓）；
 * - **原生文件类** ✓：由 `files/` 与 `source_guard.rs` 给出 ✓，拼写与那边一致 ✓；
 * - **应用自身类** ✓：应用自己的失败 ✓；
 * - **捕获类** ✓：**未捕获的错误从哪来** ✓（渲染期、脚本、拒绝、启动、后台）✓。
 */
import {MESSAGE_CATEGORIES, type MessageCategory} from './messageCategories';
export {MESSAGE_CATEGORIES, type MessageCategory};

/**
 * 文案要的参数 ✓：**上限这类事实由拥有它的那一侧给出** ✓（§8.5 ✓）
 * ⇒⇒ 表里不写死数字 ✓ ⇒⇒ 用户看得到"多少" ✓。
 */
export interface MessageParams {
  /** 字节上限 ✓：原生侧随机器码给出 ✓，或应用侧的常量给出 ✓。 */
  limitBytes?: number | undefined;
  /** 字符上限 ✓：编辑器那份源文上限 ✓。 */
  limitChars?: number | undefined;
}

/** 一条文案 ✓：要么是一句 ✓，要么是"参数 ⇒ 一句" ✓。 */
export type MessageText = string | ((params: MessageParams) => string);

/**
 * 类别 → 用户可见的文案。
 *
 * **只收"用户可行动或可理解"的那些** ✓；其余的（应用自己用错了句柄、句柄已失效、
 * 内部状态不可用、路径或名字不可用）**不是用户造成的** ⇒⇒ 用户看一句通用失败即可 ✓，
 * 机器码仍留在报告里给日志与诊断 ✓。
 */
/**
 * **类别 → 用户可见的文案** ✓ ⇒⇒ 导出是为了**能对账** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 出处：`册B B4.5 契约节（notify-surface）` ✓ ⇒⇒⇒④
 */
export const MESSAGE_TEXTS: Partial<Record<MessageCategory, MessageText>> = {
  'native-source-denied': '当前窗口无权使用原生文件能力',
  'native-target-missing': '文件已被移走或重命名',
  'native-permission-denied': '没有权限访问这个文件',
  'native-io-failed': '文件读写失败',
  'native-dialog-failed': '系统文件对话框打不开',
  // **上限由拒绝它的那一侧给出** ✓ ⇒⇒ 说得出是多少 ✓ ⇒⇒ 没有就退回一句 ✓。
  'file-too-large': ({limitBytes}) =>
    limitBytes === undefined
      ? '文件超过可处理的大小上限'
      : `文件超过 ${formatBytes(limitBytes)} 的上限`,
  'invalid-utf8': '文件不是合法的 UTF-8 文本',
  'not-a-file': '目标不是一个普通文件',
  'not-a-regular-target': '目标不是一个普通文件',
  'unknown-file-key': '这个文件已经不再可访问',
  'print-failed': '打印失败',
  'app-internal-failed': '应用内部出了点问题，这次操作没有生效',
  'document-open-failed': '这个文档没能打开',
  'export-failed': '导出失败，请重试',
  'export-blocked': '这个产物在此平台无法导出',
  'export-page-limit': '超过五页上限，请改用分页图',
  'export-avif-unsupported': '此环境编不出 AVIF，请改选 PNG',
  // **捕获没成的四种** ✓ ⇒⇒ 各说各的 ✓ ⇒⇒ 用户看得出下一步 ⇒⇒⇒④
  'export-image-rejected': '导出图失败，这份内容无法转成图片',
  'export-image-blank': '导出图失败，这一页在图里是空的，请改用 PDF 导出',
  'export-image-pagination-timeout': '导出图失败，页面分页未完成，请稍后再试',
  'export-image-canvas-unavailable': '导出图失败，浏览器没有可用的画布',
  'export-image-encode-failed': '导出图失败，编码没有成功',
  'export-image-assemble-failed': '导出图失败，产物没有组装出来',
  'save-failed': '保存失败，内容仍在工作区',
  'storage-corrupted': '部分记录已损坏，原始数据已保留',
  'storage-unreadable': '存储读不出来，原始数据未改写',
  'preview-unavailable': '这一份预览没能生成',
  'preview-failed': '预览生成失败，请查看日志里的判由',
  'import-rejected': '这个文件没能导入',
  'input-too-large': ({limitChars}) =>
    limitChars === undefined
      ? '文档超过源文大小上限，本次输入未应用'
      : `文档超过 ${limitChars} 个字符的源文上限，本次输入未应用`,
  'storage-write-failed': '这次改动没能存下来，原数据未动',
  // 不进通知面（横幅已有那句 ✓）：文案只为词表完整（`hasText` 那道门 ✓）。
  'storage-degraded': '存储以降级方式运行，详见启动横幅',
  render: '这一部分没能显示',
  unhandled: '有个操作没能完成',
  rejection: '有个操作没能完成',
  startup: '工作台没能完全启动',
  worker: '后台处理没能完成',
};

/** 通用文案：不属于"用户可行动"那一类的失败 ⇒ 用户看到这一句 ✓。 */
export const GENERIC_FAILURE_TEXT = '文件操作失败';

/**
 * 草稿维度 ⇒ 文案 ✓（§2.2 ✓）。
 *
 * **说草稿就说草稿** ✓ ⇒⇒ 不写没有主语的"已更新 / 已保存" ✓。
 */
export const DRAFT_STATUS_TEXTS: {updated: string; saved: string} = {
  updated: '草稿已更新',
  saved: '草稿已保存',
};

/**
 * 同步维度 ⇒ 文案 ✓（§2.2 ✓）。
 *
 * **说文件就说文件** ✓ ⇒⇒ 不与草稿那一行混着说 ✓。
 */
export const SYNC_STATUS_TEXTS: Record<SyncStatus, string> = {
  none: '无同步目标',
  /** **目标不在了** ✓ ⇒⇒ **说清为什么保存灰着** ✓ ⇒⇒ **另存为是出路** ✓（§8.2 ✓）。 */
  'target-missing': '那个本地文件已经不在了，请另存为',
  synced: '已同步',
  unsynced: '未同步',
  failed: '同步失败',
};

/**
 * **自动同步与草稿模式** ✓（`runtime-and-ui.md` §6 ✓）。
 *
 * **成功不进消息区** ✓：状态台说话（"未同步"→"已同步" ✓）⇓⇒ 消息区只说例外 ✓。
 */
export const AUTO_SYNC_TEXTS = {
  /** 自动写回失败 ✓：**连败只报头一次** ✓（去重在调用方 ✓）。 */
  failed: '自动同步失败：文件暂时写不进去，稍后会重试',
  /** **聚焦巡检拉入了外部版本** ✓（干净文档 ✓）。 */
  pulled: '已载入文件的外部修改',
  /** **草稿模式里另存成功后，原文档回退到绑定文件的当前内容** ✓（§6.3 ✓）。 */
  reverted: '已回退到文件的当前内容',
  /** **脏文档保留草稿** ✓（写回前守卫会再确认 ✓）。 */
  kept: '文件已被外部修改；这里保留你的编辑，写回前会再次确认',
  /** **绑定的文件没了** ✓：内容仍可编辑 ✓，另存为是出口 ✓。 */
  missing: '绑定的文件已不存在；内容仍可编辑，另存为可保存到新文件',
  /** **草稿模式常驻状态** ✓：沙盒里的人必须一直看得见 ✓。 */
  draftMode: '草稿模式：改动不写入文件',
} as const;

/**
 * 引用资源维度 ⇒ 文案 ✓（设计《本地资源支持》§9 ✓）。
 *
 * **说引用就说引用** ✓ ⇒⇒ 不与草稿 / 同步那两行混着说 ✓。
 * **计数是派生量** ✓ ⇒⇒ 文案不带数字 ⇒⇒ 组件拼"有 N 处…" ✓。
 */
export const RESOURCE_STATUS_TEXTS: {pending: string; pendingHint: string; unavailable: string} = {
  /** **待处理** ✓ ⇒⇒ 未关联本地文件 ⇒⇒ 关联后按其所在目录读取相对引用 ✓（M6-3 ✓）。 */
  pending: '处引用待处理',
  pendingHint: '未关联本地文件：关联后按其所在目录读取相对引用',
  /** **资源不可用** ✓ ⇒⇒ 不静默裂图 ✓（M6-2 ✓）。 */
  unavailable: '处引用资源未能解析',
};

/**
 * 稳定码 → 用户文案 ✓：**认不出的码给通用的一句** ✓ ⇒⇒ 不猜它意味着什么 ✓
 * （与 `fileFailureMessage` 同一款式 ✓）。
 * **码表在引擎** ✓（§3.1 第 3 件 ✓）：`Record<ResourceReadReason, string>` 钉完备 ⇒⇒
 * 引擎加码而这里没翻译 = 编译红 ✓（翻译留在应用 ✓，归属已归位 ✓）。
 */
export const RESOURCE_REASON_TEXTS: Record<ResourceReadReason, string> = {
  'resource-out-of-bounds': '引用越出了授权目录',
  'resource-link-rejected': '路径里有链接（符号链接或重解析点）',
  'resource-read-unavailable': '此平台不启用本地资源读取',
  'remote-not-allowed': '外部图片未允许联网收集',
  'resource-type-disallowed': '这个类型的资源不内联',
  'resource-signature-mismatch': '声明类型与实际字节不一致',
  'file-too-large': '超过单次读取上限（10MiB）',
  'resource-too-large': '超过单次读取上限（10MiB）',
  'resource-budget-exceeded': '超出文档资源总预算（25MiB）',
  'resource-count-exceeded': '超出资源数量上限（128 项）',
  'use-external-unsupported': '跨文件的 use 引用暂不支持',
  'not-a-file': '引用的目标不是文件',
  'native-target-missing': '文件不在了',
  'resource-read-failed': '读取失败',
};
export function resourceReasonText(code: string): string {
  // 入参保持 string ✓：陈旧产物可能带已退役的码 ⇒⇒ 认不出给通用的一句 ✓（不猜 ✓）。
  return RESOURCE_REASON_TEXTS[code as ResourceReadReason] ?? '资源不可用';
}

/**
 * 顶栏那个分裂按钮 ⇒ 文案 ✓（§8.2 ✓、§8.5 ✓）。
 *
 * **主区叫「保存」** ✓ ⇒⇒ 用户熟悉这个动作 ✓ ⇒⇒ **提示写清它做什么** ✓ ⇒⇒ **不叫"同步"** ✓
 * ⇒⇒ 那是实现里的说法 ✓ ⇒⇒ 用户不需要那个词 ✓（§6.4 ✓）。
 */
export const SAVE_CONTROL_TEXTS = {
  /** 主区 ✓：点击即**把这一份写到一个本地文件** ✓（§6.4 ✓、§8.2 ✓）。 */
  writeBack: '保存',
  /** 菜单里那项 ✓：写明它写回哪里 ✓（§8.5 ✓）。 */
  writeBackMenu: '保存（写回文件）',
  /** 菜单里另存为 ✓。 */
  saveAs: '另存为…',
  /** 主区的提示 ✓：写清它做什么 ✓（§6.4 ✓）。 */
  writeBackHint: '写回文件',
  /**
   * **关联为空时那一句** ✓：这一份还没有本地文件 ✓ ⇒⇒ **点击会选一个** ✓ ⇒⇒
   * **文件名留空** ✓ ⇒⇒ 用户自己填 ✓（§8.2 ✓）。
   */
  pickTargetHint: '这一份还没有关联本地文件，点击后选一个',
  /**
   * **关联无效时那一句** ✓：那个文件不在了 ✓ ⇒⇒ **说清为什么不能点** ✓ ⇒⇒
   * **不给一个必然失败的按钮** ✓ ⇒⇒ **另存为是出路** ✓（§8.2 ✓、§8.5 ✓）。
   */
  invalidTargetHint: '那个本地文件已经不在了，请另存为',
  /** 没有同步目标时那一项的说明 ✓：说清为什么不能点 ✓ ⇒⇒ **不弹提示** ✓（§8.5 ✓）。 */
  noTargetHint: '这一份还没有关联本地文件',
};

/**
 * 冲突那三个选择 ⇒ 文案 ✓（§8.5 ✓、§8.6 ✓）。
 *
 * **覆盖 / 重载 / 取消** ✓ ⇒⇒ 三个答案各落到一项写回结果上 ✓（§6.5 ✓）。
 *
 * **每个选择都写明它做什么** ✓ ⇒⇒ **"重载"要写清本地改动不保留** ✓ ⇒⇒
 * **那是有人交出了自己的改动** ✓ ⇒⇒ 用户点之前就知道 ✓（§6.5 ✓）。
 */
export const CONFLICT_TEXTS = {
  title: '这个文件在应用外被改过',
  /** 说明应用外有改动 ✓ ⇒⇒ 请用户做决定 ✓ ⇒⇒ **不是一条告知** ✓（§8.6 ✓）。 */
  description: '应用外有改动，请选择怎么处理。',
  overwrite: '覆盖',
  overwriteHint: '用草稿覆盖文件',
  reload: '重载',
  reloadHint: '用文件覆盖草稿，本地改动不保留',
  cancel: '取消',
  cancelHint: '两边都不动，下次保存还会再问',
};

/**
 * 那几处确认 ⇒ 文案 ✓。
 *
 * **说清删掉的是什么、删掉之后会怎样** ✓ ⇒⇒ 用户知道自己在答应什么 ✓。
 */
export const CONFIRM_TEXTS = {
  delete: {
    title: '删除文档',
    // 两种勾选状态下都必须为真：记录的删除在工作区内不可恢复；勾了回收站，源文件还能从系统回收站找回。
    description: '删除后这份文档将从工作区移除，未保存的编辑内容不会保留。',
    confirm: '删除',
    trashLabel: '同时移入系统回收站',
    trashUnavailable: '仅桌面端支持移入回收站',
  },
  gate: {title: '写回文件', confirm: '继续'},
  saveAs: {title: '另存到新文件', confirm: '另存'},
  closeTab: {title: '关闭标签页', confirm: '继续'},
  draftRestore: {
    title: '恢复同步',
    description: '将放弃草稿中的改动，载入磁盘上的最新内容。想保留这些编辑，请先「另存为」。',
    confirm: '放弃草稿并同步',
  },
  clearRecoveries: {
    title: '清除恢复提示',
    description: '将清除已保存的损坏恢复副本并隐藏当前提示。建议先点击「下载恢复备份」保存副本。',
    confirm: '已备份并清除',
  },
  cancel: '取消',
};

/**
 * 同步失败 ⇒ 文案 ✓（§8.5 ✓、§8.6 ✓）。
 *
 * **说清失败的是文件、不是草稿** ✓ ⇒⇒ 用户知道东西还在 ✓ ⇒⇒ **给重试入口** ✓。
 */
export const SYNC_FAILURE_HINT = '草稿已在工作区，失败的是文件';
export const SYNC_FAILURE_RETRY = '重试';

/**
 * 写回那一次的反馈 ⇒ 文案 ✓（§6.5 ✓、§8.5 ✓）。
 *
 * **一句话一处** ✓ ⇒⇒ 界面不自己拼句子 ✓ ⇒⇒ 一处改，处处改 ✓。
 *
 * **"本地改动不保留"只出现在一种情况里** ✓ ⇒⇒ 用户选重载那一次 ✓ ⇒⇒ 自动反向同步不说 ✓
 * ⇒⇒ 那是**有人交出了自己的改动** ✓ ⇒⇒ 那一句是给那次人听的 ✓（§6.5 ✓）。
 */
export const SYNC_FEEDBACK_TEXTS: Record<SyncFeedbackKind, string> = {
  written: '已写回文件',
  reloaded: '已按文件的最新内容更新了草稿',
  'reloaded-discarding': '已按文件的最新内容更新了草稿，本地改动不保留',
  cancelled: '两边都没有改动，下次保存还会再问',
};

/**
 * **那一条的语气** ✓ ⇒⇒ **与文案在一处** ✓ ⇒⇒ 一处改，处处改 ✓。
 *
 * **写回成功** ⇒⇒ 成功 ✓；**交出了本地改动** ⇒⇒ 提醒 ✓（不是失败 ✓）；
 * **两边都没动** ⇒⇒ 一句告知 ✓。
 */
export const SYNC_FEEDBACK_TONES: Record<
  SyncFeedbackKind,
  'success' | 'info' | 'warning' | 'error'
> = {
  written: 'success',
  reloaded: 'success',
  'reloaded-discarding': 'warning',
  cancelled: 'info',
};

/**
 * **输入冲突的那一句** ✓ ⇒⇒ **滚动被丢掉时说的** ✓ ⇒⇒⇒④
 *
 * **为什么在这里** ✓ ⇒⇒ 字与语气在文案表里 ✓ ⇒⇒ 界面不自己拼句子 ✓ ⇒⇒⇒④
 */
/**
 * **并发输入被打断** ⇒⇒ 文案 ✓（总体设计 §4.3.1 ✓）⇒⇒⇒④
 *
 * **是对话框，不是通知** ⇒⇒ 通知打断不了用户 ⇒⇒ 打断了，两路交织的状态才不存在 ⇒⇒⇒④
 * **说清发生了什么、接下来怎么做** ⇒⇒ 用户知道刚才那一下没有生效 ⇒⇒⇒④
 */
export const INPUT_INTERRUPT_TEXTS = {
  title: '一次只能进行一个操作',
  description:
    '刚才有两路输入同时在进行（例如按着键时滚动或点击），这次操作没有生效。请松开后重新操作。',
  acknowledge: '知道了',
};

/**
 * 另存为 ⇒ 文案 ✓（§6.2 ✓、§8.5 ✓）。
 *
 * **取消不是失败** ✓ ⇒⇒ 一句告知 ✓ ⇒⇒ **不弹错误** ✓（§9 ✓）。
 * **那个文件已经开着** ⇒⇒ 说清没有另存 ✓ ⇒⇒ 用户知道为什么没成 ✓。
 */
export const SAVE_AS_TEXTS = {
  saved: '已另存为新文档',
  cancelled: '已取消另存为',
  alreadyBound: '那个文件已经开着，没有另存',
  /**
   * **写出去了，但读没有确认** ✓ ⇒⇒ **关联不成立** ✓ ⇒⇒ 说清那一句 ✓（§8.5 ✓）。
   */
  unconfirmed: '文件已经写出去了，但没能读回来确认，因此没有建立关联',
  /**
   * **跨目录那一句** ✓（§6.2 ✓、M5-10 ✓）。
   *
   * **说清后果** ✓ ⇒⇒ 相对引用会按新位置解释 ⇒⇒ 可能裂图 ✓。
   * **两个可选项都在这一句里** ✓ ⇒⇒ 接受 ✓；**或先在原目录另存、再手动搬运资源** ✓。
   */
  crossDirectory:
    '另存到另一个目录后，正文里的相对图片引用会按新位置解释（可能裂图）。要么接受这一点，要么先在原目录另存、再手动搬运资源。要继续吗？',
};

/**
 * **写到新目标** ⇒ 文案 ✓（§8.2 ✓、§8.5 ✓）。
 *
 * **那是"关联为空时那一次保存"** ✓ ⇒⇒ **写成功即建立关联** ✓ ⇒⇒ 说清这一点 ✓。
 * **取消不是失败** ✓ ⇒⇒ 一句告知 ✓ ⇒⇒ **不弹错误** ✓（§9 ✓）。
 */
export const SAVE_TO_TEXTS = {
  saved: '已保存，并关联到那个文件',
  cancelled: '已取消保存',
  alreadyBound: '那个文件已经开着，没有保存过去',
  /**
   * **写出去了，但读没有确认** ✓ ⇒⇒ **关联不成立** ✓ ⇒⇒ 说清那一句 ✓（§8.5 ✓）。
   */
  unconfirmed: '文件已经写出去了，但没能读回来确认，因此没有建立关联',
};

/**
 * **门那两句** ⇒ 文案 ✓（§6.1 ✓、§8.5 ✓）。
 *
 * **目标没了** ⇒⇒ 说清它没了 ✓ ⇒⇒ 说清继续会怎样 ✓ ⇒⇒ **用户答的是"是/否"** ✓。
 * **写不进去** ⇒⇒ 说清写不进去了 ✓ ⇒⇒ 说清另存是出路 ✓ ⇒⇒ **不猜** ✓。
 */
export const GATE_TEXTS = {
  missing: '那个本地文件已经不在了。要继续写过去吗？继续会重新创建它。',
  unwritable: '那个本地文件写不进去了。要另存到一个新文件吗？',
};

/**
 * 关闭标签页那一次 ⇒ 文案 ✓（M5-8 ✓、§8.5 ✓）。
 *
 * **只问写那件** ✓ ⇒⇒ 草稿没存住**不在这儿问** ✓ ⇒⇒ 那一条自己报它自己 ✓（§9 ✓）。
 * **"保存"现在指写回文件** ✓ ⇒⇒ 那一句说的是**写回文件** ✓（§6.4 ✓）。
 * **说清关掉会怎样** ✓ ⇒⇒ 用户知道自己在答应什么 ✓。
 */
export const CLOSE_TAB_TEXTS: Record<Exclude<CloseTabReason, 'none'>, string> = {
  unsynced: '这份文档还有没写回文件的改动。要写回文件后关闭标签页吗？',
};

/** 类别 → 文案。认不出的类别给通用的一句 ✓：不猜它意味着什么 ✓。 */
export function messageText(category: string, params?: MessageParams): string {
  const text = MESSAGE_TEXTS[category as MessageCategory];
  if (text === undefined) return GENERIC_FAILURE_TEXT;
  return typeof text === 'string' ? text : text(params ?? {});
}

/** 这个类别有没有自己的文案（= 用户可行动或可理解）✓。 */
export function hasOwnText(category: string): boolean {
  return Object.prototype.hasOwnProperty.call(MESSAGE_TEXTS, category);
}

/**
 * 一次失败的报告。
 *
 * `detail` 是**原始文本** ⇒⇒ 只进控制台，不进日志、不进用户面 ✓
 * （基座 §5.2 的硬约束 ✓）。
 *
 * `cause` 是**原始异常本身** ⇒⇒ 控制台按它打（带可点的栈 ✓）⇒⇒ 借的是
 * `Error.cause` 的那个形状 ✓（设计 §7.1 ✓）⇒⇒ 日志与用户面都不碰它 ✓。
 *
 * `diagnosticId` 是**受控诊断锚点** ✓（`e-\d+`）：短、稳定、可复述 ✓ ⇒⇒
 * 用户面、控制台与桌面落盘日志共用它 ✓ ⇒⇒ 拿它直接定位那一条（INV-LOG-2）✓。
 */
export interface ProblemReport {
  category: MessageCategory;
  diagnosticId?: string;
  detail?: string;
  cause?: unknown;
  /**
   * **定位串** ✓：**在我们自己的构建产物里的位置** ✓ ⇒⇒ **不含用户数据** ✓ ⇒⇒
   * **可以进日志** ✓（基座 §5.2 ✓）⇒⇒ **日志因此能指出是哪儿** ✓ ⇒⇒
   * **原始异常 message 仍然只进控制台** ✓。
   */
  source?: string;
  /**
   * **关联 id** ✓ ⇒⇒ **这一次失败属于哪次调用** ✓ ⇒⇒
   * ⇒⇒ 原生侧按它把失败落在**同一个 span** 里 ✓ ⇒⇒
   * ⇒⇒ 日志于是能看出"这次导出里出的事" ✓ ⇒⇒（基座 §5.2 ✓）⇒⇒
   */
  callId?: string;
}

/** 消息端口：应用层只认这个接口 ✓，不认 console、不认 log_event ✓。 */
export interface MessagePort {
  report(report: ProblemReport): Promise<void>;
  /**
   * **回传一条业务事件** ✓ ⇒⇒ 原生侧记进**同一份日志** ✓ ⇒⇒
   * 页面那次调用与原生侧那条记录**对得上** ✓ ⇒⇒ 出了问题能一路串起来 ✓。
   *
   * **只有那几样字段** ✓ ⇒⇒ 不带自由正文 ✓ ⇒⇒ 用户数据不落日志 ✓。
   */
  event(event: WebEvent): Promise<void>;
}

/**
 * **页面侧能回传的业务事件** ✓：**六种** ✓ ⇒⇒ 与原生侧那份枚举同名 ✓ ⇒⇒
 * 两边对得上 ✓ ⇒⇒ 未知的一律被原生侧拒收 ✓。
 */
export type WebEventKind =
  | 'page_ready'
  | 'call_started'
  | 'call_finished'
  | 'page_error'
  | 'resource_status'
  | 'startup_timing';

/**
 * **启动各段的时刻** ✓（毫秒，从页面导航开始算 ✓）⇒⇒ 键与原生侧那份结构同名 ✓ ⇒⇒
 * 多一个键原生侧整条拒收 ✓ ⇒⇒ 没走到的段就不带 ✓（《启动与加载》§2 ✓）。
 */
export interface StartupTimings {
  script?: number;
  modules?: number;
  first_commit?: number;
  db_open?: number;
  read?: number;
  checked?: number;
  main_ui?: number;
}

/** 启动各段的名字 ✓：与 `StartupTimings` 的键是同一份 ✓。 */
export type StartupPhase = keyof StartupTimings;

/**
 * **页面侧可回传的命令名（封闭联合类型）** ✓：与 `src-tauri/src/commands.rs` 的 `WebCommand` 一一对应 ✓。
 */
export type WebCommandName =
  | 'get_platform_info'
  | 'select_native_open'
  | 'select_native_save'
  | 'read_native_text'
  | 'write_native_bytes'
  | 'write_native_sync'
  | 'detect_native_target'
  | 'is_native_same_directory'
  | 'is_native_target_present'
  | 'release_native_file'
  | 'page_export'
  | 'print_native_pdf'
  | 'read_native_resource'
  | 'sync_window_theme'
  | 'write_native_zip_manifest'
  | 'render_native_diagram'
  | 'persist_native_binding'
  | 'remove_native_binding'
  | 'restore_native_bindings'
  | 'load_native_workspace'
  | 'save_native_document'
  | 'delete_native_document'
  | 'list_native_recoveries'
  | 'clear_native_recoveries'
  | 'import_native_workspace'
  | 'write_native_workspace_kv'
  | 'list_system_fonts'
  | 'encode_avif';

/**
 * **页面调用结果（封闭联合类型）** ✓：与 `src-tauri/src/logging/web.rs` 的 `WebResult` 一一对应 ✓。
 */
export type WebCallResult = 'ok' | 'denied' | 'error' | 'cancelled' | 'blocked';

/** 一条业务事件的字段 ✓：**有界的几样** ✓ ⇒⇒ 没有自由正文 ✓。 */
export interface WebEvent {
  kind: WebEventKind;
  /** **这一次调用的标识** ✓ ⇒⇒ 与原生侧那条记录对得上 ✓。 */
  callId?: string;
  /** **受控诊断锚点** ✓（`e-\d+`）⇒⇒ 贯通界面通知编号与落盘日志（INV-LOG-2）✓。 */
  diagnosticId?: string;
  /** **原生侧或页面侧命令名** ✓（封闭联合类型，与 `WebCommand` 对齐 ✓）。 */
  command?: WebCommandName;
  /** **结果** ✓（封闭联合类型，与 `WebResult` 对齐 ✓）。 */
  result?: WebCallResult;
  /** **失败类别** ✓（两侧共享的封闭词表 ✓，[messageCategories](./messageCategories.ts) ✓）。 */
  errorCategory?: MessageCategory;
  /** **这次导出的产物** ✓ ⇒⇒ 固定枚举（那份封闭清单 ✓）⇒⇒ */
  exportFormat?: ExportFormat;
  /**
   * **定位串** ✓（有界 200 ✓）：资源解析事件用它带"哪条引用、什么判由"
   * （`引用:判由` ✓）⇒⇒ 与失败报告的 source 同一判法 ⇒⇒ 日志能答"下一次同样的事是哪儿" ✓。
   */
  source?: string;
  /** **启动各段的时刻** ✓：只有 `startup_timing` 带 ✓（别的事件带了原生侧拒收 ✓）。 */
  timings?: StartupTimings;
  /** **库里有几份文档** ✓：只有 `startup_timing` 带 ✓ ⇒⇒ 一个数 ⇒⇒ 不含内容 ✓。 */
  documents?: number;
  /** **字节数** ✓：启动事件里是库的体量（正文字符数 ＋ 资产字节数 ✓）。 */
  bytes?: number;
}
