import {appendFile, mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {DEV_LOG_PATH} from '../src/platform/devLogPath.ts';

export {DEV_LOG_PATH};

/**
 * **开发服务器写的那份日志** ✓ ⇒⇒ 浏览器那一轮也留下文件 ✓ ⇒⇒⇒④
 *
 * **为什么要有** ⇒⇒ 浏览器那一轮没有原生日志 ⇒⇒ 失败只在控制台里 ⇒⇒ 关掉标签页就没了 ⇒⇒⇒④
 * ⇒⇒ 下一轮同样失败时就没有证据可看 ⇒⇒⇒④
 *
 * **与原生那份同形** ✓ ⇒⇒ 字段名一样、顺序一样 ⇒⇒ 两边能对着读 ⇒⇒⇒④
 * **没有原生的那几样** ⇒⇒ `run_id` / `span` / `at` 是原生侧自己的位置 ⇒⇒ 浏览器这边没有 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 那份文件与原生那份形状一样、字段少几个 ⇒⇒⇒④**
 */

/** **一条载荷** ✓ ⇒⇒ 与页面侧发的那份同形 ✓ ⇒⇒⇒④ */
export type DevLogPayload = Record<string, unknown>;

/** **启动各段** ✓ ⇒⇒ 与原生侧 `StartupTimings` 那七个键同名 ✓ ⇒⇒⇒④ */
const STARTUP_PHASES = [
  'script',
  'modules',
  'first_commit',
  'db_open',
  'read',
  'checked',
  'main_ui',
] as const;

/** **日志目录** ✓ ⇒⇒ 与原生那份同一个目录 ✓ ⇒⇒ 应用带在哪儿就在哪儿 ✓ ⇒⇒⇒④ */
export const DEV_LOG_DIR = 'log';

/** **上限** ✓ ⇒⇒ 一条载荷不许无限大 ✓ ⇒⇒ 与原生那份那份上限同量级 ✓ ⇒⇒⇒④ */
const MAX_PAYLOAD_BYTES = 16 * 1024;

/**
 * **文件名** ✓ ⇒⇒ 按实例与日期分文件 ✓ ⇒⇒ 与原生那份同一套规矩 ✓ ⇒⇒⇒④
 *
 * **为什么带 pid** ✓ ⇒⇒ 两个开发服务器不写同一个文件 ✓ ⇒⇒ 一个文件只有一个写者 ✓ ⇒⇒⇒④
 */
export function devLogFileName(pid: number, now = new Date()): string {
  return `markflow.dev.${pid}.log.${now.toISOString().slice(0, 10)}`;
}

/**
 * **一行** ✓ ⇒⇒ 与原生那份同形 ✓ ⇒⇒⇒④
 *
 * **字段顺序** ✓ ⇒⇒ 原生侧按名字排序 ⇒⇒ 这边也按名字排 ⇒⇒ 两份读法一致 ✓ ⇒⇒⇒④
 */
export function formatDevLogLine(payload: DevLogPayload, now = new Date()): string {
  const kind = typeof payload.event === 'string' ? payload.event : 'unknown';
  const level = kind === 'page_error' ? 'WARN' : 'INFO';
  const fields: Record<string, string> = {};
  const put = (name: string, value: unknown) => {
    if (value === undefined || value === null) return;
    const text = typeof value === 'string' ? value : String(value);
    if (!text) return;
    fields[name] = text;
  };
  put('call_id', payload.call_id);
  put('command', payload.command);
  put('error_category', payload.error_category);
  put('export_format', payload.export_format);
  put('result', payload.result);
  put('bytes', payload.bytes);
  put('documents', payload.documents);
  /**
   * **启动各段的时刻** ✓ ⇒⇒ 一段一个 `ms_` 字段 ⇒⇒ 与原生那份同名 ✓ ⇒⇒⇒④
   * ⇒⇒ 只认那七个键 ✓ ⇒⇒ 别的键不进这一行（原生那边整条拒收 ✓ ⇒⇒ 这边至少不放大它）⇒⇒⇒④
   */
  if (payload.timings !== null && typeof payload.timings === 'object') {
    const timings = payload.timings as Record<string, unknown>;
    for (const phase of STARTUP_PHASES) {
      const value = timings[phase];
      if (typeof value === 'number' && Number.isFinite(value)) put('ms_' + phase, value);
    }
  }
  /**
   * **定位串里的空格换成下划线** ✓ ⇒⇒ 人读形态里那一条始终是一行 ✓ ⇒⇒ 与原生侧同一规矩 ✓ ⇒⇒⇒④
   */
  if (typeof payload.source === 'string')
    fields.source = payload.source.slice(0, 200).replace(/ /g, '_');
  put('origin', 'web');
  put('page_build', payload.build);
  put('page_event', kind);
  const rendered = Object.keys(fields)
    .sort()
    .map((name) => `${name}=${fields[name]}`)
    .join(' ');
  return `${now.toISOString()} ${level} event=web_event ${rendered}`.trimEnd();
}

/**
 * **追加一行** ✓ ⇒⇒ 目录没有就建 ✓ ⇒⇒ 日志不是业务路径 ⇒⇒ 建不出来也不报给用户 ✓ ⇒⇒⇒④
 */
export async function appendDevLogLine(
  directory: string,
  fileName: string,
  line: string,
): Promise<void> {
  try {
    await mkdir(join(directory, DEV_LOG_DIR), {recursive: true});
    await appendFile(join(directory, DEV_LOG_DIR, fileName), line + '\n', 'utf8');
  } catch {
    /** **写不出去就算了** ✓ ⇒⇒ 日志失败不变成业务失败 ✓ ⇒⇒⇒④ */
  }
}

/** **中间件要碰的那几样** ✓ ⇒⇒ 只认形状 ⇒⇒ 好测 ⇒⇒⇒④ */
export interface DevLogRequest {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  on(event: 'data', listener: (chunk: string) => void): void;
  on(event: 'end', listener: () => void): void;
}
export interface DevLogResponse {
  statusCode: number;
  end(): void;
}

/**
 * **收下页面发来的那条载荷** ✓ ⇒⇒ 写进文件 ⇒⇒⇒④
 *
 * **只收那个路径上的 POST** ✓ ⇒⇒ 别的照常往下走 ✓ ⇒⇒⇒④
 * **答 204** ✓ ⇒⇒ 页面那边不关心内容 ⇒⇒⇒④
 */
export function createDevLogMiddleware(options: {
  readonly directory: string;
  readonly fileName: string;
  readonly now?: () => Date;
}): (req: DevLogRequest, res: DevLogResponse, next: () => void) => void {
  const now = options.now ?? (() => new Date());
  return (req, res, next) => {
    if (req.method !== 'POST' || !req.url?.startsWith(DEV_LOG_PATH)) return next();
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      const payload = parseDevLogPayload(body);
      if (payload)
        void appendDevLogLine(
          options.directory,
          options.fileName,
          formatDevLogLine(payload, now()),
        );
      res.statusCode = 204;
      res.end();
    });
  };
}

/**
 * **收一条载荷** ✓ ⇒⇒ 太大就拒 ✓ ⇒⇒ 与原生侧那份上限同一量级 ✓ ⇒⇒⇒④
 */
export function parseDevLogPayload(body: string): DevLogPayload | undefined {
  if (body.length > MAX_PAYLOAD_BYTES) return undefined;
  try {
    const value: unknown = JSON.parse(body);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    return value as DevLogPayload;
  } catch {
    return undefined;
  }
}
