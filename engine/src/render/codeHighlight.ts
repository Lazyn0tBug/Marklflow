import {escapeHtml} from '../policy/htmlRules';

/**
 * **轻量纯 JS 词法语法高亮器（§8H P3）** ✓：
 *
 * **模型**：零 WASM、零外部依赖的线性单遍扫描器 ✓；
 * 全部原始源码字符必经 `escapeHtml` 转义且不增删任何字符，仅输出 `<span class="mf-tok-*">` 语义节点
 * （天然满足 `sanitizeDocumentHtml` 既有 `^(mf-|markflow-|language-)` 类名白名单，不放宽任何净化规则 ✓）。
 * 未知语言或超长代码块平滑退回纯转义文本 ✓。
 */

export type CodeTokenKind =
  | 'comment'
  | 'keyword'
  | 'string'
  | 'number'
  | 'type'
  | 'function'
  | 'operator'
  | 'attribute'
  | 'variable'
  | 'punctuation';

export type SupportedCodeLanguage =
  | 'javascript'
  | 'typescript'
  | 'jsx'
  | 'tsx'
  | 'json'
  | 'python'
  | 'rust'
  | 'go'
  | 'c'
  | 'cpp'
  | 'java'
  | 'shell'
  | 'sql'
  | 'markup'
  | 'css'
  | 'yaml'
  | 'toml'
  | 'markdown';

/** 超出长度上限时退回纯文本，避免超大日志/粘贴物拖慢渲染。 */
const MAX_HIGHLIGHT_LENGTH = 200_000;

const LANGUAGE_ALIASES: Readonly<Record<string, SupportedCodeLanguage>> = {
  js: 'javascript',
  javascript: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  jsx: 'jsx',
  tsx: 'tsx',
  json: 'json',
  jsonc: 'json',
  py: 'python',
  python: 'python',
  rs: 'rust',
  rust: 'rust',
  go: 'go',
  golang: 'go',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  java: 'java',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  shell: 'shell',
  console: 'shell',
  sql: 'sql',
  sqlite: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  mysql: 'sql',
  html: 'markup',
  htm: 'markup',
  xml: 'markup',
  svg: 'markup',
  css: 'css',
  scss: 'css',
  less: 'css',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  md: 'markdown',
  markdown: 'markdown',
};

export function normalizeCodeLanguage(rawLang: string | undefined): SupportedCodeLanguage | null {
  if (!rawLang) return null;
  const key = rawLang.trim().toLowerCase();
  return LANGUAGE_ALIASES[key] ?? null;
}

function span(kind: CodeTokenKind, text: string): string {
  return `<span class="mf-tok-${kind}">${escapeHtml(text)}</span>`;
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch: string): boolean {
  return isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

function isPascalType(word: string): boolean {
  if (word.length < 2) return false;
  const first = word[0]!;
  if (first < 'A' || first > 'Z') return false;
  for (let i = 1; i < word.length; i++) {
    const ch = word[i]!;
    if (ch >= 'a' && ch <= 'z') return true;
  }
  return false;
}

interface GenericProfile {
  readonly keywords: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
  readonly literals: ReadonlySet<string>;
  readonly slashLineComment?: boolean;
  readonly hashLineComment?: boolean;
  readonly dashLineComment?: boolean;
  readonly blockComment?: boolean;
  readonly tripleQuotes?: boolean;
  readonly backtickString?: boolean;
  readonly singleQuoteString?: boolean;
  readonly rustCharOrLifetime?: boolean;
  readonly caseInsensitive?: boolean;
  readonly atDecorator?: boolean;
  readonly cPreprocessor?: boolean;
  readonly rustAttribute?: boolean;
  readonly shellVars?: boolean;
  readonly jsonKeys?: boolean;
  readonly pascalTypes?: boolean;
}

const JS_KEYWORDS = new Set([
  'as',
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'finally',
  'for',
  'from',
  'function',
  'get',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'of',
  'package',
  'private',
  'protected',
  'public',
  'readonly',
  'return',
  'satisfies',
  'set',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'try',
  'type',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
  'declare',
  'abstract',
  'override',
  'namespace',
  'keyof',
  'infer',
  'is',
  'asserts',
]);

const TS_TYPES = new Set([
  'any',
  'bigint',
  'boolean',
  'never',
  'number',
  'object',
  'string',
  'symbol',
  'unknown',
  'void',
  'Array',
  'Date',
  'Error',
  'Map',
  'Promise',
  'Record',
  'Readonly',
  'Partial',
  'Required',
  'Omit',
  'Pick',
  'RegExp',
  'Set',
  'WeakMap',
  'WeakSet',
]);

const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

const GENERIC_PROFILES: Partial<Record<SupportedCodeLanguage, GenericProfile>> = {
  javascript: {
    keywords: JS_KEYWORDS,
    types: TS_TYPES,
    literals: JS_LITERALS,
    slashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  typescript: {
    keywords: JS_KEYWORDS,
    types: TS_TYPES,
    literals: JS_LITERALS,
    slashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  jsx: {
    keywords: JS_KEYWORDS,
    types: TS_TYPES,
    literals: JS_LITERALS,
    slashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  tsx: {
    keywords: JS_KEYWORDS,
    types: TS_TYPES,
    literals: JS_LITERALS,
    slashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  json: {
    keywords: new Set(),
    types: new Set(),
    literals: new Set(['true', 'false', 'null']),
    slashLineComment: true,
    blockComment: true,
    jsonKeys: true,
  },
  python: {
    keywords: new Set([
      'and',
      'as',
      'assert',
      'async',
      'await',
      'break',
      'case',
      'class',
      'continue',
      'def',
      'del',
      'elif',
      'else',
      'except',
      'finally',
      'for',
      'from',
      'global',
      'if',
      'import',
      'in',
      'is',
      'lambda',
      'match',
      'nonlocal',
      'not',
      'or',
      'pass',
      'raise',
      'return',
      'try',
      'while',
      'with',
      'yield',
    ]),
    types: new Set([
      'bool',
      'bytes',
      'dict',
      'float',
      'int',
      'list',
      'object',
      'set',
      'str',
      'tuple',
      'Any',
      'Callable',
      'Dict',
      'Iterable',
      'List',
      'Mapping',
      'Optional',
      'Sequence',
      'Set',
      'Tuple',
      'Union',
    ]),
    literals: new Set(['True', 'False', 'None', 'self', 'cls']),
    hashLineComment: true,
    tripleQuotes: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  rust: {
    keywords: new Set([
      'as',
      'async',
      'await',
      'break',
      'const',
      'continue',
      'crate',
      'dyn',
      'else',
      'enum',
      'extern',
      'fn',
      'for',
      'if',
      'impl',
      'in',
      'let',
      'loop',
      'match',
      'mod',
      'move',
      'mut',
      'pub',
      'ref',
      'return',
      'self',
      'static',
      'struct',
      'super',
      'trait',
      'type',
      'unsafe',
      'use',
      'where',
      'while',
    ]),
    types: new Set([
      'bool',
      'char',
      'f32',
      'f64',
      'i8',
      'i16',
      'i32',
      'i64',
      'i128',
      'isize',
      'str',
      'u8',
      'u16',
      'u32',
      'u64',
      'u128',
      'usize',
      'Box',
      'Option',
      'Result',
      'Self',
      'String',
      'Vec',
    ]),
    literals: new Set(['true', 'false', 'Some', 'None', 'Ok', 'Err']),
    slashLineComment: true,
    blockComment: true,
    rustCharOrLifetime: true,
    rustAttribute: true,
    pascalTypes: true,
  },
  go: {
    keywords: new Set([
      'break',
      'case',
      'chan',
      'const',
      'continue',
      'default',
      'defer',
      'else',
      'fallthrough',
      'for',
      'func',
      'go',
      'goto',
      'if',
      'import',
      'interface',
      'map',
      'package',
      'range',
      'return',
      'select',
      'struct',
      'switch',
      'type',
      'var',
    ]),
    types: new Set([
      'any',
      'bool',
      'byte',
      'comparable',
      'complex64',
      'complex128',
      'error',
      'float32',
      'float64',
      'int',
      'int8',
      'int16',
      'int32',
      'int64',
      'rune',
      'string',
      'uint',
      'uint8',
      'uint16',
      'uint32',
      'uint64',
      'uintptr',
    ]),
    literals: new Set(['true', 'false', 'nil', 'iota']),
    slashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    pascalTypes: true,
  },
  c: {
    keywords: new Set([
      'auto',
      'break',
      'case',
      'const',
      'continue',
      'default',
      'do',
      'else',
      'enum',
      'extern',
      'for',
      'goto',
      'if',
      'inline',
      'register',
      'restrict',
      'return',
      'sizeof',
      'static',
      'struct',
      'switch',
      'typedef',
      'union',
      'volatile',
      'while',
    ]),
    types: new Set([
      'bool',
      'char',
      'double',
      'float',
      'int',
      'long',
      'short',
      'signed',
      'size_t',
      'ssize_t',
      'uint8_t',
      'uint16_t',
      'uint32_t',
      'uint64_t',
      'int8_t',
      'int16_t',
      'int32_t',
      'int64_t',
      'unsigned',
      'void',
    ]),
    literals: new Set(['true', 'false', 'NULL']),
    slashLineComment: true,
    blockComment: true,
    singleQuoteString: true,
    cPreprocessor: true,
  },
  cpp: {
    keywords: new Set([
      'alignas',
      'alignof',
      'auto',
      'break',
      'case',
      'catch',
      'class',
      'concept',
      'const',
      'consteval',
      'constexpr',
      'constinit',
      'continue',
      'co_await',
      'co_return',
      'co_yield',
      'decltype',
      'default',
      'delete',
      'do',
      'else',
      'enum',
      'explicit',
      'export',
      'extern',
      'final',
      'for',
      'friend',
      'goto',
      'if',
      'inline',
      'mutable',
      'namespace',
      'new',
      'noexcept',
      'operator',
      'override',
      'private',
      'protected',
      'public',
      'requires',
      'return',
      'sizeof',
      'static',
      'static_assert',
      'struct',
      'switch',
      'template',
      'this',
      'throw',
      'try',
      'typedef',
      'typename',
      'union',
      'using',
      'virtual',
      'volatile',
      'while',
    ]),
    types: new Set([
      'bool',
      'char',
      'char16_t',
      'char32_t',
      'double',
      'float',
      'int',
      'long',
      'short',
      'signed',
      'size_t',
      'std',
      'string',
      'string_view',
      'uint8_t',
      'uint16_t',
      'uint32_t',
      'uint64_t',
      'int8_t',
      'int16_t',
      'int32_t',
      'int64_t',
      'unsigned',
      'vector',
      'void',
      'wchar_t',
    ]),
    literals: new Set(['true', 'false', 'nullptr', 'NULL']),
    slashLineComment: true,
    blockComment: true,
    singleQuoteString: true,
    cPreprocessor: true,
    pascalTypes: true,
  },
  java: {
    keywords: new Set([
      'abstract',
      'assert',
      'break',
      'case',
      'catch',
      'class',
      'continue',
      'default',
      'do',
      'else',
      'enum',
      'extends',
      'final',
      'finally',
      'for',
      'if',
      'implements',
      'import',
      'instanceof',
      'interface',
      'native',
      'new',
      'package',
      'private',
      'protected',
      'public',
      'record',
      'return',
      'sealed',
      'static',
      'super',
      'switch',
      'synchronized',
      'this',
      'throw',
      'throws',
      'transient',
      'try',
      'var',
      'volatile',
      'while',
      'yield',
    ]),
    types: new Set([
      'boolean',
      'byte',
      'char',
      'double',
      'float',
      'int',
      'long',
      'short',
      'void',
      'Boolean',
      'Integer',
      'List',
      'Long',
      'Map',
      'Object',
      'Optional',
      'Set',
      'String',
    ]),
    literals: new Set(['true', 'false', 'null']),
    slashLineComment: true,
    blockComment: true,
    singleQuoteString: true,
    atDecorator: true,
    pascalTypes: true,
  },
  shell: {
    keywords: new Set([
      'case',
      'do',
      'done',
      'elif',
      'else',
      'esac',
      'export',
      'fi',
      'for',
      'function',
      'if',
      'in',
      'local',
      'readonly',
      'return',
      'select',
      'set',
      'shift',
      'source',
      'then',
      'unset',
      'until',
      'while',
    ]),
    types: new Set([
      'awk',
      'bun',
      'cargo',
      'cat',
      'cd',
      'chmod',
      'cp',
      'curl',
      'docker',
      'echo',
      'find',
      'git',
      'grep',
      'ls',
      'mkdir',
      'mv',
      'node',
      'npm',
      'npx',
      'pnpm',
      'printf',
      'python',
      'python3',
      'rm',
      'sed',
      'sudo',
      'tar',
      'test',
      'touch',
      'xargs',
    ]),
    literals: new Set(['true', 'false']),
    hashLineComment: true,
    backtickString: true,
    singleQuoteString: true,
    shellVars: true,
  },
  sql: {
    keywords: new Set([
      'add',
      'all',
      'alter',
      'and',
      'as',
      'asc',
      'between',
      'by',
      'case',
      'check',
      'column',
      'constraint',
      'create',
      'cross',
      'default',
      'delete',
      'desc',
      'distinct',
      'drop',
      'else',
      'end',
      'exists',
      'explain',
      'foreign',
      'from',
      'full',
      'group',
      'having',
      'in',
      'index',
      'inner',
      'insert',
      'into',
      'is',
      'join',
      'key',
      'left',
      'like',
      'limit',
      'not',
      'offset',
      'on',
      'or',
      'order',
      'outer',
      'primary',
      'references',
      'returning',
      'right',
      'select',
      'set',
      'table',
      'then',
      'union',
      'unique',
      'update',
      'using',
      'values',
      'view',
      'when',
      'where',
      'with',
    ]),
    types: new Set([
      'bigint',
      'blob',
      'bool',
      'boolean',
      'char',
      'date',
      'decimal',
      'double',
      'float',
      'int',
      'integer',
      'json',
      'jsonb',
      'numeric',
      'real',
      'serial',
      'smallint',
      'text',
      'time',
      'timestamp',
      'uuid',
      'varchar',
    ]),
    literals: new Set(['true', 'false', 'null']),
    dashLineComment: true,
    blockComment: true,
    backtickString: true,
    singleQuoteString: true,
    caseInsensitive: true,
  },
};

function scanQuoted(code: string, start: number, quote: string, multiline: boolean): number {
  let i = start + 1;
  const n = code.length;
  while (i < n) {
    const ch = code[i]!;
    if (ch === '\\' && i + 1 < n) {
      i += 2;
      continue;
    }
    if (ch === quote) return i + 1;
    if (!multiline && ch === '\n') return i;
    i++;
  }
  return n;
}

function scanTripleQuoted(code: string, start: number, quote: string): number {
  const delim = quote + quote + quote;
  let i = start + 3;
  const n = code.length;
  while (i < n) {
    if (code[i] === '\\' && i + 1 < n) {
      i += 2;
      continue;
    }
    if (code.startsWith(delim, i)) return i + 3;
    i++;
  }
  return n;
}

function scanNumber(code: string, start: number): number {
  let i = start;
  const n = code.length;
  if (code[i] === '0' && i + 1 < n && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
    i += 2;
    while (i < n && (isHexDigit(code[i]!) || code[i] === '_')) i++;
    return i;
  }
  if (
    code[i] === '0' &&
    i + 1 < n &&
    (code[i + 1] === 'b' || code[i + 1] === 'B' || code[i + 1] === 'o' || code[i + 1] === 'O')
  ) {
    i += 2;
    while (i < n && (isDigit(code[i]!) || code[i] === '_')) i++;
    return i;
  }
  while (i < n && (isDigit(code[i]!) || code[i] === '_')) i++;
  if (i < n && code[i] === '.' && i + 1 < n && isDigit(code[i + 1]!)) {
    i++;
    while (i < n && (isDigit(code[i]!) || code[i] === '_')) i++;
  }
  if (i < n && (code[i] === 'e' || code[i] === 'E')) {
    let j = i + 1;
    if (j < n && (code[j] === '+' || code[j] === '-')) j++;
    if (j < n && isDigit(code[j]!)) {
      i = j + 1;
      while (i < n && (isDigit(code[i]!) || code[i] === '_')) i++;
    }
  }
  // Optional numeric suffix (e.g. 12n, 3u32, 1.5f64)
  if (i < n && isIdentStart(code[i]!)) {
    while (i < n && isIdentPart(code[i]!)) i++;
  }
  return i;
}

function skipHorizontalSpace(code: string, start: number): number {
  let i = start;
  while (i < code.length && (code[i] === ' ' || code[i] === '\t')) i++;
  return i;
}

function highlightGeneric(code: string, profile: GenericProfile): string {
  const out: string[] = [];
  const n = code.length;
  let i = 0;

  while (i < n) {
    const ch = code[i]!;
    const next = i + 1 < n ? code[i + 1]! : '';

    // Line comments
    if (
      (profile.slashLineComment && ch === '/' && next === '/') ||
      (profile.dashLineComment && ch === '-' && next === '-')
    ) {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }

    if (profile.hashLineComment && ch === '#') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }

    // Block comments
    if (profile.blockComment && ch === '/' && next === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? n : close + 2;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }

    // C / C++ preprocessor directive at line start
    if (profile.cPreprocessor && ch === '#') {
      let j = i + 1;
      while (j < n && (code[j] === ' ' || code[j] === '\t')) j++;
      const wordStart = j;
      while (j < n && isIdentPart(code[j]!)) j++;
      if (j > wordStart) {
        out.push(span('attribute', code.slice(i, j)));
        i = j;
        continue;
      }
    }

    // Rust attribute #[...] / #![...]
    if (
      profile.rustAttribute &&
      ch === '#' &&
      (next === '[' || (next === '!' && code[i + 2] === '['))
    ) {
      let j = i + (next === '!' ? 3 : 2);
      let depth = 1;
      while (j < n && depth > 0) {
        if (code[j] === '[') depth++;
        else if (code[j] === ']') depth--;
        j++;
      }
      out.push(span('attribute', code.slice(i, j)));
      i = j;
      continue;
    }

    // Decorators / annotations (@Component, @dataclass)
    if (profile.atDecorator && ch === '@' && isIdentStart(next)) {
      let j = i + 2;
      while (j < n && (isIdentPart(code[j]!) || code[j] === '.')) j++;
      out.push(span('attribute', code.slice(i, j)));
      i = j;
      continue;
    }

    // Shell variables ($VAR, ${VAR}, $1, $@)
    if (profile.shellVars && ch === '$') {
      if (next === '{') {
        const close = code.indexOf('}', i + 2);
        const end = close === -1 ? n : close + 1;
        out.push(span('variable', code.slice(i, end)));
        i = end;
        continue;
      }
      if (next && (isIdentStart(next) || isDigit(next) || '@*?#-$!'.includes(next))) {
        let j = i + 2;
        if (isIdentStart(next)) {
          while (j < n && isIdentPart(code[j]!)) j++;
        }
        out.push(span('variable', code.slice(i, j)));
        i = j;
        continue;
      }
    }

    // Shell CLI flags (--flag, -f) preceded by whitespace
    if (
      profile.shellVars &&
      ch === '-' &&
      (i === 0 || code[i - 1] === ' ' || code[i - 1] === '\t') &&
      next &&
      (next === '-' || isIdentStart(next))
    ) {
      let j = i + 1;
      while (j < n && (isIdentPart(code[j]!) || code[j] === '-')) j++;
      out.push(span('attribute', code.slice(i, j)));
      i = j;
      continue;
    }

    // Python triple-quoted strings
    if (profile.tripleQuotes && (ch === '"' || ch === "'") && next === ch && code[i + 2] === ch) {
      const end = scanTripleQuoted(code, i, ch);
      out.push(span('string', code.slice(i, end)));
      i = end;
      continue;
    }

    // Double-quoted strings (and JSON keys)
    if (ch === '"') {
      const end = scanQuoted(code, i, '"', false);
      const tokenText = code.slice(i, end);
      if (profile.jsonKeys) {
        const after = skipHorizontalSpace(code, end);
        if (code[after] === ':') {
          out.push(span('attribute', tokenText));
          i = end;
          continue;
        }
      }
      out.push(span('string', tokenText));
      i = end;
      continue;
    }

    // Single-quoted strings
    if (profile.singleQuoteString && ch === "'") {
      const end = scanQuoted(code, i, "'", false);
      out.push(span('string', code.slice(i, end)));
      i = end;
      continue;
    }

    // Rust char literal ('a', '\n') vs lifetime ('a, 'static)
    if (profile.rustCharOrLifetime && ch === "'") {
      if (next === '\\') {
        const end = scanQuoted(code, i, "'", false);
        out.push(span('string', code.slice(i, end)));
        i = end;
        continue;
      }
      if (i + 2 < n && code[i + 2] === "'") {
        out.push(span('string', code.slice(i, i + 3)));
        i += 3;
        continue;
      }
      if (isIdentStart(next)) {
        let j = i + 2;
        while (j < n && isIdentPart(code[j]!)) j++;
        out.push(span('variable', code.slice(i, j)));
        i = j;
        continue;
      }
    }

    // Backtick template / raw strings
    if (profile.backtickString && ch === '`') {
      const end = scanQuoted(code, i, '`', true);
      out.push(span('string', code.slice(i, end)));
      i = end;
      continue;
    }

    // Numbers
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      const end = scanNumber(code, i);
      out.push(span('number', code.slice(i, end)));
      i = end;
      continue;
    }

    // Identifiers, keywords, types, literals, function names
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(code[j]!)) j++;
      const word = code.slice(i, j);
      const lookup = profile.caseInsensitive ? word.toLowerCase() : word;
      if (profile.keywords.has(lookup)) {
        out.push(span('keyword', word));
      } else if (profile.literals.has(lookup)) {
        out.push(span('number', word));
      } else if (profile.types.has(lookup)) {
        out.push(span('type', word));
      } else if (code[skipHorizontalSpace(code, j)] === '(') {
        out.push(span('function', word));
      } else if (profile.pascalTypes && isPascalType(word)) {
        out.push(span('type', word));
      } else {
        out.push(escapeHtml(word));
      }
      i = j;
      continue;
    }

    // Operators
    if ('+-*/%=!<>&|^~?'.includes(ch)) {
      let j = i + 1;
      while (j < n && '+-*/%=!<>&|^~?'.includes(code[j]!) && j - i < 3) {
        // Avoid swallowing comment openings like `//`, `/*`, or SQL `--`
        if (
          (profile.slashLineComment && code[j] === '/' && code[j + 1] === '/') ||
          (profile.blockComment && code[j] === '/' && code[j + 1] === '*') ||
          (profile.dashLineComment && code[j] === '-' && code[j + 1] === '-')
        ) {
          break;
        }
        j++;
      }
      out.push(span('operator', code.slice(i, j)));
      i = j;
      continue;
    }

    // Punctuation
    if ('{}[]();,:'.includes(ch)) {
      out.push(span('punctuation', ch));
      i++;
      continue;
    }

    out.push(escapeHtml(ch));
    i++;
  }

  return out.join('');
}

function highlightMarkup(code: string): string {
  const out: string[] = [];
  const n = code.length;
  let i = 0;

  while (i < n) {
    if (code.startsWith('<!--', i)) {
      const close = code.indexOf('-->', i + 4);
      const end = close === -1 ? n : close + 3;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }
    if (code.startsWith('<!', i)) {
      const close = code.indexOf('>', i + 2);
      const end = close === -1 ? n : close + 1;
      out.push(span('keyword', code.slice(i, end)));
      i = end;
      continue;
    }
    if (code[i] === '<' && i + 1 < n && (code[i + 1] === '/' || isIdentStart(code[i + 1]!))) {
      const closing = code[i + 1] === '/';
      out.push(span('punctuation', closing ? '</' : '<'));
      i += closing ? 2 : 1;
      const nameStart = i;
      while (i < n && /[A-Za-z0-9_:-]/.test(code[i]!)) i++;
      if (i > nameStart) out.push(span('type', code.slice(nameStart, i)));
      // Tag attributes until '>' or '/>'
      while (i < n && code[i] !== '>') {
        if (code[i] === '/' && code[i + 1] === '>') {
          out.push(span('punctuation', '/>'));
          i += 2;
          break;
        }
        if (/\s/.test(code[i]!)) {
          out.push(escapeHtml(code[i]!));
          i++;
          continue;
        }
        if (code[i] === '=') {
          out.push(span('operator', '='));
          i++;
          continue;
        }
        if (code[i] === '"' || code[i] === "'") {
          const end = scanQuoted(code, i, code[i]!, true);
          out.push(span('string', code.slice(i, end)));
          i = end;
          continue;
        }
        if (/[A-Za-z0-9_:@.-]/.test(code[i]!)) {
          const attrStart = i;
          while (i < n && /[A-Za-z0-9_:@.-]/.test(code[i]!)) i++;
          out.push(span('attribute', code.slice(attrStart, i)));
          continue;
        }
        out.push(escapeHtml(code[i]!));
        i++;
      }
      if (i < n && code[i] === '>') {
        out.push(span('punctuation', '>'));
        i++;
      }
      continue;
    }
    if (code[i] === '&') {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9#]/.test(code[j]!) && j - i < 12) j++;
      if (j < n && code[j] === ';') {
        out.push(span('number', code.slice(i, j + 1)));
        i = j + 1;
        continue;
      }
    }
    out.push(escapeHtml(code[i]!));
    i++;
  }

  return out.join('');
}

function highlightCss(code: string): string {
  const out: string[] = [];
  const n = code.length;
  let i = 0;

  while (i < n) {
    const ch = code[i]!;
    const next = i + 1 < n ? code[i + 1]! : '';

    if (ch === '/' && next === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? n : close + 2;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '/' && next === '/') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out.push(span('comment', code.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = scanQuoted(code, i, ch, false);
      out.push(span('string', code.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '@' && /[A-Za-z_-]/.test(next)) {
      let j = i + 2;
      while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++;
      out.push(span('keyword', code.slice(i, j)));
      i = j;
      continue;
    }
    if (ch === '-' && next === '-' && i + 2 < n && /[A-Za-z0-9_-]/.test(code[i + 2]!)) {
      let j = i + 2;
      while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++;
      out.push(span('variable', code.slice(i, j)));
      i = j;
      continue;
    }
    if (ch === '#' && isHexDigit(next)) {
      let j = i + 1;
      while (j < n && isHexDigit(code[j]!)) j++;
      if (j - i === 4 || j - i === 5 || j - i === 7 || j - i === 9) {
        out.push(span('number', code.slice(i, j)));
        i = j;
        continue;
      }
    }
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      let j = scanNumber(code, i);
      while (j < n && /[A-Za-z%]/.test(code[j]!)) j++;
      out.push(span('number', code.slice(i, j)));
      i = j;
      continue;
    }
    if ((ch === '.' || ch === '#') && /[A-Za-z_-]/.test(next)) {
      let j = i + 2;
      while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++;
      out.push(span('type', code.slice(i, j)));
      i = j;
      continue;
    }
    if (/[A-Za-z_-]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++;
      const word = code.slice(i, j);
      const after = skipHorizontalSpace(code, j);
      if (code[after] === ':') {
        out.push(span('attribute', word));
      } else if (code[after] === '(') {
        out.push(span('function', word));
      } else {
        out.push(escapeHtml(word));
      }
      i = j;
      continue;
    }
    if ('{}();:,'.includes(ch)) {
      out.push(span('punctuation', ch));
      i++;
      continue;
    }
    out.push(escapeHtml(ch));
    i++;
  }

  return out.join('');
}

function highlightKeyValueLines(code: string, mode: 'yaml' | 'toml'): string {
  const lines = code.split('\n');
  const out = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return escapeHtml(line);
    if (trimmed.startsWith('#')) return span('comment', line);
    if (mode === 'yaml' && (trimmed === '---' || trimmed === '...')) {
      return span('keyword', line);
    }
    if (mode === 'toml' && trimmed.startsWith('[')) {
      const hash = line.indexOf('#');
      if (hash !== -1) {
        return span('keyword', line.slice(0, hash)) + span('comment', line.slice(hash));
      }
      return span('keyword', line);
    }

    const sep = mode === 'yaml' ? ':' : '=';
    const parts: string[] = [];
    let i = 0;
    const n = line.length;

    // Leading indentation & YAML list dash
    while (i < n && (line[i] === ' ' || line[i] === '\t')) {
      parts.push(line[i]!);
      i++;
    }
    if (mode === 'yaml' && line[i] === '-' && (line[i + 1] === ' ' || i + 1 === n)) {
      parts.push(span('operator', '-'));
      i++;
      while (i < n && line[i] === ' ') {
        parts.push(' ');
        i++;
      }
    }

    // Check for key before separator (outside quotes)
    const sepIdx = line.indexOf(sep, i);
    const hasKey =
      sepIdx > i &&
      (mode === 'toml' ||
        sepIdx + 1 === n ||
        line[sepIdx + 1] === ' ' ||
        line[sepIdx + 1] === '\t') &&
      !line.slice(i, sepIdx).includes('#');

    if (hasKey) {
      parts.push(span('attribute', line.slice(i, sepIdx)));
      parts.push(span('punctuation', sep));
      i = sepIdx + 1;
    }

    // Highlight remainder (strings, comments, numbers/booleans)
    while (i < n) {
      const ch = line[i]!;
      if (ch === '#') {
        parts.push(span('comment', line.slice(i)));
        break;
      }
      if (ch === '"' || ch === "'") {
        const end = scanQuoted(line, i, ch, false);
        parts.push(span('string', line.slice(i, end)));
        i = end;
        continue;
      }
      if ((isDigit(ch) || ch === '-') && (i === 0 || ' \t[:,='.includes(line[i - 1]!))) {
        let j = i + (ch === '-' ? 1 : 0);
        if (j < n && isDigit(line[j]!)) {
          while (j < n && /[0-9._eE+-:TZ]/.test(line[j]!)) j++;
          parts.push(span('number', line.slice(i, j)));
          i = j;
          continue;
        }
      }
      if (isIdentStart(ch)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_-]/.test(line[j]!)) j++;
        const word = line.slice(i, j);
        if (/^(true|false|null|yes|no|~)$/i.test(word)) {
          parts.push(span('number', word));
        } else {
          parts.push(escapeHtml(word));
        }
        i = j;
        continue;
      }
      if ('[]{},'.includes(ch)) {
        parts.push(span('punctuation', ch));
        i++;
        continue;
      }
      parts.push(escapeHtml(ch));
      i++;
    }

    return parts.join('');
  });
  return out.join('\n');
}

function highlightMarkdown(code: string): string {
  return code
    .split('\n')
    .map((line) => {
      if (/^\s*#{1,6}\s/.test(line)) return span('keyword', line);
      if (/^\s*```/.test(line)) return span('punctuation', line);
      if (/^\s*>/.test(line)) return span('comment', line);
      const parts: string[] = [];
      let i = 0;
      const n = line.length;
      while (i < n) {
        if (line[i] === '`') {
          const close = line.indexOf('`', i + 1);
          if (close !== -1) {
            parts.push(span('string', line.slice(i, close + 1)));
            i = close + 1;
            continue;
          }
        }
        if (line.startsWith('**', i)) {
          const close = line.indexOf('**', i + 2);
          if (close !== -1) {
            parts.push(span('type', line.slice(i, close + 2)));
            i = close + 2;
            continue;
          }
        }
        if (line[i] === '[') {
          const mid = line.indexOf('](', i + 1);
          if (mid !== -1) {
            const close = line.indexOf(')', mid + 2);
            if (close !== -1) {
              parts.push(
                span('function', line.slice(i, mid + 1)) +
                  span('variable', line.slice(mid + 1, close + 1)),
              );
              i = close + 1;
              continue;
            }
          }
        }
        parts.push(escapeHtml(line[i]!));
        i++;
      }
      return parts.join('');
    })
    .join('\n');
}

/**
 * 将源码按语言词法高亮为安全 HTML 片段（仅含 `<span class="mf-tok-*">` 与转义文本）。
 * 未知语言或超长代码退回纯 `escapeHtml(code)`。
 */
export function highlightCode(code: string, rawLang?: string): string {
  if (!code || code.length > MAX_HIGHLIGHT_LENGTH) return escapeHtml(code);
  const lang = normalizeCodeLanguage(rawLang);
  if (!lang) return escapeHtml(code);
  if (lang === 'markup') return highlightMarkup(code);
  if (lang === 'css') return highlightCss(code);
  if (lang === 'yaml' || lang === 'toml') return highlightKeyValueLines(code, lang);
  if (lang === 'markdown') return highlightMarkdown(code);
  const profile = GENERIC_PROFILES[lang];
  return profile ? highlightGeneric(code, profile) : escapeHtml(code);
}
