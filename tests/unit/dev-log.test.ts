// @vitest-environment node
import {it, expect} from 'vitest';
import {
  appendDevLogLine,
  createDevLogMiddleware,
  devLogFileName,
  formatDevLogLine,
  parseDevLogPayload,
  type DevLogRequest,
} from '../../scripts/devLog';
import {eventPayload, reportPayload} from '@/src/platform/logPayload';
import {createWebMessagePort} from '@/src/platform/web/messages';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';

/**
 * **浏览器那一轮也留下日志** ✓ ⇒⇒ 开发服务器写的那份与原生那份同形 ⇒⇒⇒④
 *
 * **为什么要有** ⇒⇒ 浏览器那一轮没有原生日志 ⇒⇒ 失败只在控制台里 ⇒⇒ 关掉标签页就没了 ⇒⇒⇒④
 * ⇒⇒ 下一轮同样失败时就没有证据可看 ⇒⇒⇒④
 */
it('把一条业务事件写成与原生那份同形的一行', () => {
  const line = formatDevLogLine(
    {
      event: 'call_started',
      call_id: 'c-1',
      command: 'page_export',
      export_format: 'editable-html',
      build: 'abc1234',
    },
    new Date('2026-12-12T13:30:00.328Z'),
  );
  expect(line).toBe(
    '2026-12-12T13:30:00.328Z INFO event=web_event call_id=c-1 command=page_export export_format=editable-html origin=web page_build=abc1234 page_event=call_started',
  );
});

it('一次失败是 WARN，且带上类别与定位串', () => {
  const line = formatDevLogLine(
    {event: 'page_error', error_category: 'export-failed', source: 'src/a.ts:1', call_id: 'c-2'},
    new Date('2026-12-12T13:30:00.328Z'),
  );
  expect(line).toContain(' WARN ');
  expect(line).toContain('error_category=export-failed');
  expect(line).toContain('source=src/a.ts:1');
  expect(line).toContain('page_event=page_error');
});

it('定位串里的空格换成下划线，那一条始终是一行', () => {
  const line = formatDevLogLine(
    {event: 'page_error', error_category: 'export-failed', source: '选择保存位置 失败'},
    new Date('2026-12-12T13:30:00.328Z'),
  );
  expect(line).toContain('source=选择保存位置_失败');
  expect(line.split('\n')).toHaveLength(1);
});

it('启动打点那一条：每段一个 ms_ 字段，再加文档数与体量', () => {
  const payload = eventPayload({
    kind: 'startup_timing',
    timings: {script: 12, modules: 310, first_commit: 402, db_open: 640, main_ui: 930},
    documents: 7,
    bytes: 524288,
  });
  const line = formatDevLogLine(payload, new Date('2026-12-18T01:00:00.000Z'));
  expect(line).toContain('page_event=startup_timing');
  expect(line).toContain('ms_script=12');
  expect(line).toContain('ms_db_open=640');
  expect(line).toContain('ms_main_ui=930');
  expect(line).toContain('documents=7');
  expect(line).toContain('bytes=524288');
  // 没记到的段不出现 ✓ ⇒⇒ 不写成 0 冒充"瞬间完成"。
  expect(line).not.toContain('ms_read');
  expect(line.split('\n')).toHaveLength(1);
});

it('拒绝不是对象、不是 JSON 与太大的载荷', () => {
  expect(parseDevLogPayload('not json')).toBeUndefined();
  expect(parseDevLogPayload('[]')).toBeUndefined();
  expect(parseDevLogPayload('"a"')).toBeUndefined();
  expect(parseDevLogPayload(JSON.stringify({event: 'page_ready'}))).toEqual({event: 'page_ready'});
  expect(parseDevLogPayload('x'.repeat(20000))).toBeUndefined();
});

it('文件名按实例与日期分，两个开发服务器不写同一个文件', () => {
  const now = new Date('2026-12-12T13:30:00.328Z');
  expect(devLogFileName(123, now)).toBe('markflow.dev.123.log.2026-12-12');
  expect(devLogFileName(456, now)).not.toBe(devLogFileName(123, now));
});

it('写进当前目录下的 log 子目录', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'markflow-dev-log-'));
  await appendDevLogLine(directory, 'markflow.dev.1.log.2026-12-12', '一行');
  const text = await readFile(join(directory, 'log', 'markflow.dev.1.log.2026-12-12'), 'utf8');
  expect(text).toBe('一行\n');
});

it('开发服务器只收那个路径上的 POST，并把它写进文件', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'markflow-dev-log-'));
  const fileName = 'markflow.dev.1.log.2026-12-12';
  const middleware = createDevLogMiddleware({
    directory,
    fileName,
    now: () => new Date('2026-12-12T13:30:00.328Z'),
  });
  /** **别的一律往下走** ✓ ⇒⇒ 开发服务器还有别的路由 ⇒⇒⇒④ */
  let passed = 0;
  middleware(
    {method: 'GET', url: '/', on: () => undefined},
    {statusCode: 0, end: () => undefined},
    () => {
      passed += 1;
    },
  );
  expect(passed).toBe(1);
  /** **那条路径的 POST ⇒⇒ 收下并写文件 ⇒⇒⇒④ */
  let status = 0;
  let ended = false;
  const listeners: Record<string, (chunk?: string) => void> = {};
  const request = {
    method: 'POST',
    url: '/__markflow_log',
    on: (event: string, listener: (chunk?: string) => void) => {
      listeners[event] = listener;
    },
  } as unknown as DevLogRequest;
  middleware(
    request,
    {
      set statusCode(value: number) {
        status = value;
      },
      get statusCode() {
        return status;
      },
      end: () => {
        ended = true;
      },
    },
    () => undefined,
  );
  listeners['data']?.(JSON.stringify({event: 'call_started', command: 'page_export'}));
  listeners['end']?.();
  expect(status).toBe(204);
  expect(ended).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const text = await readFile(join(directory, 'log', fileName), 'utf8');
  expect(text).toContain('page_event=call_started');
  expect(text).toContain('command=page_export');
});

it('页面侧把载荷送到开发服务器', async () => {
  const relayed: Record<string, unknown>[] = [];
  const port = createWebMessagePort((payload) => relayed.push(payload));
  await port.event({
    kind: 'call_finished',
    callId: 'c-3',
    command: 'page_export',
    result: 'error',
    exportFormat: 'docx',
  });
  await port.report({category: 'export-failed', diagnosticId: 'e-3', source: 'src/a.ts:1'});
  expect(relayed[0]).toEqual({
    event: 'call_finished',
    call_id: 'c-3',
    command: 'page_export',
    result: 'error',
    export_format: 'docx',
  });
  expect(relayed[1]).toEqual({
    event: 'page_error',
    error_category: 'export-failed',
    source: 'src/a.ts:1',
  });
});

it('页面侧与原生侧发的是同一份载荷形状', () => {
  expect(eventPayload({kind: 'page_ready'})).toEqual({event: 'page_ready'});
  expect(reportPayload({category: 'export-failed', diagnosticId: 'e-3'})).toEqual({
    event: 'page_error',
    error_category: 'export-failed',
    source: undefined,
  });
});

it('载荷的字段名与原生那份一致', () => {
  /** **原生侧按这些名字收** ⇒⇒ 名字变了 ⇒⇒ 那条记录就没了 ⇒⇒⇒④ */
  const payload = eventPayload({
    kind: 'call_started',
    callId: 'c-4',
    command: 'page_export',
    result: 'ok',
    exportFormat: 'print-pdf',
  });
  expect(Object.keys(payload).sort()).toEqual([
    'call_id',
    'command',
    'event',
    'export_format',
    'result',
  ]);
});
