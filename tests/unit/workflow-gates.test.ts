import {expect, it} from 'vitest';
import {inspectSource} from '../../scripts/check-workflow-gates';

/**
 * **工作流文件自己的门**（故障档案 CI-14）⇒⇒ 这里核的是**规则本身**（喂合成的源码）⇒⇒ ⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 真文件由 `bun run check:workflow-gates`（在 `lint` 里）逐个核** ⇒⇒ **⇒⇒ 打开时违规数为 0** ⇒⇒ ⇒④
 */

const HEAD = `name: CI
permissions:
  contents: read
jobs:
  check:
    steps:
      - name: Check out source
        uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
      - name: Set up Bun
        uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2
        with:
          bun-version: '1.4.2'
          no-cache: true
`;

const check = (source: string) => inspectSource('w.yml', source);

it('每一处 action 都钉到 SHA', () => {
  expect(check(HEAD)).toEqual([]);
  // **换成 tag** ⇒⇒ 同一份提交在不同时候跑的是不同的东西 ⇒⇒ ⇒④
  const unpinned = HEAD.replace(
    'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
    'actions/checkout@v4',
  );
  expect(check(unpinned).join('\n')).toContain('没钉到 SHA');
});

it('本地工作流引用不算没钉住', () => {
  const local = `name: X
permissions:
  contents: read
jobs:
  quality:
    uses: ./.github/workflows/ci.yml
`;
  expect(check(local)).toEqual([]);
});

it('setup-bun 必须关缓存', () => {
  expect(check(HEAD)).toEqual([]);
  // **留了缓存** ⇒⇒ runner 的缓存是跨分支共享的 ⇒⇒ ⇒④
  const cached = HEAD.replace('          no-cache: true\n', '');
  expect(check(cached).join('\n')).toContain('no-cache');
});

it('用了 $VAR 的步骤必须显式声明 shell', () => {
  const withVar = `name: X
permissions:
  contents: read
jobs:
  build:
    steps:
      - name: Collect
        shell: bash
        env:
          TARGET: abc
        run: bun scripts/x.ts "$TARGET"
`;
  expect(check(withVar)).toEqual([]);
  // **不声明** ⇒⇒ Windows 上那六个字符是字面量 ⇒⇒ ⇒④
  const noShell = withVar.replace('        shell: bash\n', '');
  expect(check(noShell).join('\n')).toContain('显式声明 shell');
});

it('run: 里不直接展开模板', () => {
  const ok = `name: X
permissions:
  contents: read
jobs:
  build:
    steps:
      - name: Run
        shell: bash
        env:
          TARGET: abc
        run: bun scripts/x.ts "$TARGET"
`;
  expect(check(ok)).toEqual([]);
  // **直接展开** ⇒⇒ 模板注入这条路就存在 ⇒⇒ ⇒④
  const injected = ok.replace(
    '        run: bun scripts/x.ts "$TARGET"',
    '        run: bun scripts/x.ts ${{ matrix.target }}',
  );
  expect(check(injected).join('\n')).toContain('不要直接展开模板');
});

it('权限必须声明且只读', () => {
  expect(check(HEAD)).toEqual([]);
  // **没声明** ⇒⇒ 默认可能是写 ⇒⇒ ⇒④
  const none = HEAD.replace('permissions:\n  contents: read\n', '');
  expect(check(none).join('\n')).toContain('没有声明 permissions');
  // **放大** ⇒⇒ 权限过大是能被利用的形状 ⇒⇒ ⇒④
  const wide = HEAD.replace('  contents: read', '  contents: write');
  expect(check(wide).join('\n')).toContain('要只读');
});

it('报告要指到具体那一步', () => {
  const bad = HEAD.replace(
    'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
    'actions/checkout@v4',
  );
  const [failure] = check(bad);
  expect(failure).toContain('w.yml:');
  // **是第几步** ⇒⇒ 矩阵里的列表项不算 step ⇒⇒ ⇒④
  expect(failure).toContain(':7');
});

it('文件不是合法 YAML 时报出来，而不是抛异常', () => {
  // **解析不了** ⇒⇒ 那本身就是问题 ⇒⇒ ⇒④
  const broken =
    'name: X\npermissions:\n  contents: read\njobs:\n  a:\n    steps:\n      - name: x\n        uses: a\n       run: y\n';
  expect(check(broken).join('\n')).toContain('不是合法的 YAML');
});

it('job 引用别的工作流也要钉住', () => {
  const ok = `name: X
permissions:
  contents: read
jobs:
  quality:
    uses: ./.github/workflows/ci.yml
`;
  expect(check(ok)).toEqual([]);
  // **job 也能拉别的工作流来跑** ⇒⇒ 那也是别人家的代码 ⇒⇒ ⇒④
  const remote = `name: X
permissions:
  contents: read
jobs:
  quality:
    uses: someone/shared/.github/workflows/build.yml@v1
`;
  expect(check(remote).join('\n')).toContain('没钉到 SHA');
});

it('job 自己不能放大权限', () => {
  const ok = `name: X
permissions:
  contents: read
jobs:
  build:
    permissions:
      contents: read
    steps:
      - name: Run
        run: echo hi
`;
  expect(check(ok)).toEqual([]);
  // **顶层只是上限** ⇒⇒ job 里再写一个就是另开一个口子 ⇒⇒ ⇒④
  const wide = ok.replace('      contents: read', '      contents: write');
  expect(check(wide).join('\n')).toContain('这个 job 的 permissions');
});
