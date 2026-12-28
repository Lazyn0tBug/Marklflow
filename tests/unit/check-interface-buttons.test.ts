import {describe, it, expect} from 'vitest';
import {
  checkButtons,
  checkContractDefinition,
  checkContractStyle,
  CONTRACT,
  DEFINES_CONTRACT,
  STATE_RULES,
} from '../../scripts/check-interface-buttons';

/**
 * **界面层按钮那道门** ✓ ⇒⇒ 它盯的是"状态只有一处"这条规矩 ✓ ⇒⇒⇒④
 *
 * **它能听出两种坏处** ✓ ⇒⇒ 少了契约 ✓ ⇒⇒ 位置算错 ✓ ⇒⇒⇒④
 */

describe('界面层的按钮都带着状态契约', () => {
  it('带着契约的过了', () => {
    expect(
      checkButtons([
        {path: 'src/components/x.tsx', source: '<button className="mf-button px-2">好</button>'},
      ]),
    ).toEqual([]);
  });

  it('没带契约的当场说出来', () => {
    const failures = checkButtons([
      {path: 'src/components/x.tsx', source: '<button className="px-2">好</button>'},
    ]);
    expect(failures.join('\n')).toContain('src/components/x.tsx:1');
    expect(failures.join('\n')).toContain(CONTRACT);
  });

  it('标签里有箭头也不会算错位置', () => {
    // **`onClick={() => …}` 里的 `=>`** ✓ ⇒⇒ 那不是标签的结尾 ✓ ⇒⇒⇒④
    const failures = checkButtons([
      {
        path: 'src/components/x.tsx',
        source: [
          '<button',
          '  onClick={() => {',
          '    go();',
          '  }}',
          '  className="px-2"',
          '>好</button>',
        ].join('\n'),
      },
    ]);
    expect(failures.join('\n')).toContain('src/components/x.tsx:1');
  });

  it('标签在同一行闭合时，位置也算得对', () => {
    // **一行写完的标签** ✓ ⇒⇒ 那一行里有 `=>` ✓ ⇒⇒ 深度才算得准 ✓ ⇒⇒⇒④
    const failures = checkButtons([
      {
        path: 'src/components/x.tsx',
        source: ['<button onClick={() => go()}>', '  坏的', '</button>'].join('\n'),
      },
    ]);
    expect(failures.join('\n')).toContain('src/components/x.tsx:1');
  });

  it('多行的标签也算得对', () => {
    expect(
      checkButtons([
        {
          path: 'src/components/x.tsx',
          source: ['<button', '  className="mf-button px-2"', '>', '  好', '</button>'].join('\n'),
        },
      ]),
    ).toEqual([]);
  });
});

describe('定义那一处与样式那一份', () => {
  it('定义那一处带着契约', () => {
    const files = [{path: DEFINES_CONTRACT, source: "const base = 'mf-button';"}];
    expect(checkContractDefinition(files)).toEqual([]);
  });

  it('定义那一处把契约弄丢了，当场说出来', () => {
    const files = [{path: DEFINES_CONTRACT, source: "const base = '';"}];
    const failures = checkContractDefinition(files);
    expect(failures.join('\n')).toContain(DEFINES_CONTRACT);
    expect(failures.join('\n')).toContain(CONTRACT);
  });

  it('定义那一份找不到了，当场说出来', () => {
    const failures = checkContractDefinition([]);
    expect(failures.join('\n')).toContain(DEFINES_CONTRACT);
  });

  it('样式那份定义了契约，焦点与禁用两条都在', () => {
    const source = [
      '.' + CONTRACT + ' {',
      '  outline: none;',
      '}',
      '.' + CONTRACT + ':focus-visible {',
      '  outline: 2px solid red;',
      '}',
      '.' + CONTRACT + ':disabled {',
      '  opacity: 0.5;',
      '}',
    ].join('\n');
    expect(checkContractStyle(source)).toEqual([]);
  });

  it('样式那份少了哪一条，当场说出来', () => {
    for (const rule of STATE_RULES) {
      const source = ['.' + CONTRACT + ' {', '  outline: none;', '}'].join('\n');
      const failures = checkContractStyle(source);
      expect(failures.join('\n')).toContain(rule);
    }
  });

  it('样式那份把契约整个删了，当场说出来', () => {
    const failures = checkContractStyle('body { margin: 0; }');
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain(CONTRACT);
  });
});
