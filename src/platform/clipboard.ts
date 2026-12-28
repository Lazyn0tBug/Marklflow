/**
 * **复制一段纯文本到剪贴板** ⇒⇒ 浏览器与桌面 WebView 共用 `navigator.clipboard` ⇒⇒⇒④
 *
 * **成败如实返回** ⇒⇒ 没有剪贴板接口、或宿主拒绝（非安全上下文、无用户手势）都返回 false ⇒⇒
 * 调用方据此说"已复制"还是"请手动复制" ⇒⇒ 不假装成功 ⇒⇒⇒④
 */
export async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** **运行环境的一行描述** ⇒⇒ 浏览器内核与系统（userAgent）⇒⇒ 只给问题反馈用 ⇒⇒ 不进日志 ⇒⇒⇒④ */
export function describeUserAgent(): string {
  return typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent;
}
