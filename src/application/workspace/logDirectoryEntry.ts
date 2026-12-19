/**
 * **点那个日志入口会发生什么** ✓ ⇒⇒ 一条规则 ✓ ⇒⇒ 三种结果分得开 ✓ ⇒⇒⇒④
 *
 * **模型** ✓ ⇒⇒ 端口答一个目录路径、或者没有、或者失败 ✓ ⇒⇒⇒④
 *
 * **为什么在应用层** ✓ ⇒⇒ **界面不自己判** ✓ ⇒⇒ 派生好 ✓ ⇒⇒ 组件只照着渲染 ✓ ⇒⇒⇒④
 *
 * **为什么分三种** ✓ ⇒⇒ **"这个壳没有"与"它打不开"不是一回事** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 那个目录压根不在这个壳上 ✓ ⇒⇒ 与它在但打不开 ✓ ⇒⇒ 不是一回事 ✓ ⇒⇒⇒④
 *
 * **出处** ✓ ⇒⇒ `docs/design/contracts/log-directory.json` ✓ ⇒⇒ 契约 `INV-LOGDIR-2..4` ✓ ⇒⇒⇒④
 */

/**
 * **那个入口的端口** ✓ ⇒⇒ 平台差异落在实现上 ✓ ⇒⇒ 这里只管"点了会发生什么" ✓ ⇒⇒⇒④
 *
 * **实现住在平台层** ✓ ⇒⇒ 浏览器那个壳答"没有" ✓ ⇒⇒ 桌面那个壳把目录打开 ✓ ⇒⇒⇒④
 */
export interface LogDirectoryPort {
  /**
   * **打开那个目录并把路径答回来** ✓ ⇒⇒ 没有就说没有 ✓ ⇒⇒⇒④
   *
   * **它只报应用自己的目录** ✓ ⇒⇒ 不碰文件 ✓ 不铸授权 ✓ ⇒⇒⇒④
   */
  open(): Promise<string | undefined>;
}

/**
 * **点了那个入口的三种结果** ✓ ⇒⇒ 分得开才说得清 ✓ ⇒⇒⇒④
 */
export type LogDirectoryOutcome =
  /** **打开了** ✓ ⇒⇒ 路径在这儿 ✓ ⇒⇒ 只给用户看 ✓ ⇒⇒⇒④ */
  | {readonly kind: 'opened'; readonly directory: string}
  /** **这个壳没有那个目录** ✓ ⇒⇒ 不是失败 ✓ ⇒⇒⇒④ */
  | {readonly kind: 'unavailable'}
  /** **打不开** ✓ ⇒⇒ 如实说 ✓ ⇒⇒ 不假装打开 ✓ ⇒⇒⇒④ */
  | {readonly kind: 'failed'; readonly cause: unknown};

/**
 * **打开那个日志目录** ✓ ⇒⇒ 调一次端口 ✓ ⇒⇒ 把结果分成三种 ✓ ⇒⇒⇒④
 *
 * **失败不往外抛** ✓ ⇒⇒ 这一层把"打不开"变成一种结果 ✓ ⇒⇒ 界面照着说 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 抛出去 ⇒⇒ 界面只能接到一个异常 ⇒⇒ 说不清是"没有"还是"坏了" ✓ ⇒⇒⇒④
 *
 * **路径不进失败那一条** ✓ ⇒⇒ 失败带的是原因 ✓ ⇒⇒ 路径只给用户看 ✓ ⇒⇒⇒④
 */
export async function openLogDirectory(port: LogDirectoryPort): Promise<LogDirectoryOutcome> {
  try {
    const directory = await port.open();
    if (directory === undefined) return {kind: 'unavailable'};
    return {kind: 'opened', directory};
  } catch (cause) {
    return {kind: 'failed', cause};
  }
}
