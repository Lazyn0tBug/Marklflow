/**
 * **模块说明符/路径的段级语义操作** ✓（2026-12-16 裁定：链式游标为主形）。
 *
 * **为什么是链式**：门禁脚本里有大量一至多层的目录检测（`src`、`src/core`、`src/core/engine`…），
 * 手写 startsWith 深度埋在字符串里、精确性不一（尾斜杠、`'engineering'` 误配 `'engine'`）⇒⇒
 * **每链恰一段** ⇒⇒ 深度逐段可见 ✓、段级精确从构造上成立 ✓、剥头后的分叉分类自然 ✓
 * （R4 门禁的真实形状：剥到 core 后按 engine/platform/域 路由，再对剩余段施规则 ✓）。
 *
 * **游标两态**：活/死；死链不打断（null-object ✓），终结点（`hit`/`rest`/`exactly`）收三态 ✓。
 * 与 [paths](./paths.ts) 分工：paths 管文件系统路径（pathe 底座 ✓），specs 管段语义 ✓。
 *
 * **不归它管** ✓：说明符→文件的解析（tsc/vite/vitest 的领域 ✓）；段归一（'..' 不折叠 ✓）；
 * 'bare' 与 'package' 的区分要靠解析，这里只给句法分类 ✓。
 */

export type SpecKind =
  /** `'@/…'` 应用别名。 */
  | 'alias'
  /** `'@scope/pkg/…'`（首段 '@' 开头 ⇒⇒ 头两段是包名 ✓）。 */
  | 'package'
  /** `'./…'` / `'../…'` 相对引用。 */
  | 'relative'
  /** `'/…'` 根相对（dev-server 路径形态）。 */
  | 'root'
  /** 无前缀（既可能是仓内裸路径也可能是单名包——句法上无法区分 ✓）。 */
  | 'bare';

export interface ParsedSpec {
  readonly kind: SpecKind;
  /** 别名/包名头（含尾 `/`，如 `'@/'`、`'@marklflow/engine/'`）；其余形态为 `''` ✓。 */
  readonly head: string;
  /** 段数组（`'.'`/`'..'` 作为普通段保留 ✓，不归一 ✓）。 */
  readonly segments: readonly string[];
  /** 查询串（含 `?`，如 `'?raw'`）或 `null` ✓。 */
  readonly query: string | null;
}

/** **解析说明符** ✓：一次解析 ⇒⇒ 此后判断都在段上做 ✓。 */
export function parseSpec(spec: string): ParsedSpec {
  const q = spec.indexOf('?');
  const path = q >= 0 ? spec.slice(0, q) : spec;
  const query = q >= 0 ? spec.slice(q) : null;
  if (path.startsWith('@/'))
    return {kind: 'alias', head: '@/', segments: splitSegments(path.slice(2)), query};
  if (path.startsWith('./') || path.startsWith('../'))
    return {
      kind: 'relative',
      head: '',
      // 剥 './' 前缀段 ✓：'.' 不是导航信息 ⇒⇒ 序列化时由 joinSpec 统一补回 ✓（'..' 保留为段 ✓）。
      segments: splitSegments(path.startsWith('./') ? path.slice(2) : path),
      query,
    };
  if (path.startsWith('/'))
    return {kind: 'root', head: '', segments: splitSegments(path.slice(1)), query};
  if (path.startsWith('@')) {
    const cut = path.indexOf('/', path.indexOf('/') + 1); // '@scope/pkg' 的第二个 '/'
    if (cut < 0) return {kind: 'package', head: path + '/', segments: [], query};
    return {
      kind: 'package',
      head: path.slice(0, cut + 1),
      segments: splitSegments(path.slice(cut + 1)),
      query,
    };
  }
  return {kind: 'bare', head: '', segments: splitSegments(path), query};
}

/** **序列化** ✓：`parseSpec` 的逆 ⇒⇒ 拼接只在这一处 ✓（`'..'` 打头的相对形态不加 `'./'` 前缀 ✓）。 */
export function joinSpec(parsed: ParsedSpec): string {
  const body = parsed.segments.join('/');
  const lead =
    parsed.kind === 'alias'
      ? '@/' + body
      : parsed.kind === 'package'
        ? parsed.head + body
        : parsed.kind === 'root'
          ? '/' + body
          : parsed.kind === 'relative' && parsed.segments[0] !== '..' && body
            ? './' + body
            : body;
  return lead + (parsed.query ?? '');
}

/** **段游标** ✓：活/死两态；`.after` 每链恰一段（深度即链长 ✓，死链恒死 ✓），终结点收三态 ✓。 */
export interface SpecCursor {
  /** 消费一个头部段（**不含分隔符** ✓——段级操作，不是前缀串 ✓）；未命中即死。 */
  after(head: string): SpecCursor;
  /** **是否活**（已剥各段全部命中 ✓）。 */
  readonly hit: boolean;
  /** **剩余段**：死链为 `null` ✓。 */
  readonly rest: readonly string[] | null;
  /** **精确命中**：活且无剩余段 ✓。 */
  readonly exactly: boolean;
  /** 解析产物（含 kind/query ✓）。 */
  readonly parsed: ParsedSpec;
}

/** **起游标** ✓：一次解析，链上复用 ✓。 */
export function specOf(spec: string): SpecCursor {
  return cursor(parseSpec(spec), 0);
}

function cursor(parsed: ParsedSpec, at: number): SpecCursor {
  const alive = () => at <= parsed.segments.length;
  return {
    parsed,
    after: (head) => {
      if (head.includes('/')) throw new Error('after 的段不含分隔符：段级操作 ✓');
      if (!alive() || parsed.segments[at] !== head)
        return cursor(parsed, parsed.segments.length + 1); // 死：此后恒死 ✓
      return cursor(parsed, at + 1);
    },
    get hit() {
      return alive();
    },
    get rest() {
      return alive() ? parsed.segments.slice(at) : null;
    },
    get exactly() {
      return alive() && at === parsed.segments.length;
    },
  };
}

function splitSegments(path: string): string[] {
  return path === '' ? [] : path.split('/');
}
