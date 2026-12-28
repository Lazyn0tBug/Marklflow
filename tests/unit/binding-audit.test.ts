import {describe, expect, it} from 'vitest';
import {auditBinding} from '../../src/application/workspace/bindingAudit';

/**
 * **聚焦回归的裁决表** ✓（`runtime-and-ui.md` §6.2 ✓）：
 * 自动同步让进后台基线一致 ✓ ⇒⇒ 裁决只剩"拉入 / 保留 / 丢失提示 / 无事"四格 ✓。
 * **不需要合并** ✓：双端同时编辑按不存在处理 ✓（§6 前言 ✓）。
 */
describe('focus-return binding audit', () => {
  it('reloads a clean document whose file changed externally', () => {
    expect(auditBinding({documentId: 'd', target: 'changed', dirty: false})).toBe('reload');
  });

  it('keeps the draft of a dirty document and lets the write guard confirm later', () => {
    expect(auditBinding({documentId: 'd', target: 'changed', dirty: true})).toBe('keep');
  });

  it('reports a vanished file instead of pretending nothing happened', () => {
    expect(auditBinding({documentId: 'd', target: 'missing', dirty: false})).toBe('missing');
    expect(auditBinding({documentId: 'd', target: 'missing', dirty: true})).toBe('missing');
  });

  it('does nothing for ready, unwritable and revoked targets', () => {
    expect(auditBinding({documentId: 'd', target: 'ready', dirty: true})).toBe('none');
    expect(auditBinding({documentId: 'd', target: 'unwritable', dirty: false})).toBe('none');
    expect(auditBinding({documentId: 'd', target: 'invalid', dirty: false})).toBe('none');
  });
});
