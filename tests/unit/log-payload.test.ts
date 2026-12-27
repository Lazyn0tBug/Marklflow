import {describe, expect, it} from 'vitest';
import {eventPayload, reportPayload, validDiagnosticId} from '@/src/platform/logPayload';

describe('日志载荷与诊断锚点（INV-LOG-2）', () => {
  it('INV-LOG-2 合法 diagnostic_id 进入 reportPayload 与 eventPayload，非法格式被静默忽略', () => {
    expect(validDiagnosticId('e-1')).toBe('e-1');
    expect(validDiagnosticId('e-987654321012')).toBe('e-987654321012');
    for (const invalid of [
      undefined,
      '',
      'e-0',
      'e-01',
      'e-abc',
      'e-1234567890123',
      'diag-1',
      'e-1\nfake=1',
    ]) {
      expect(validDiagnosticId(invalid)).toBeUndefined();
    }

    const report = reportPayload({
      category: 'export-failed',
      diagnosticId: 'e-12',
      detail: '不应落盘的原始异常细节',
      cause: new Error('secret'),
      source: 'export.ts:42',
      callId: 'call-9',
    });
    expect(report).toEqual({
      event: 'page_error',
      error_category: 'export-failed',
      source: 'export.ts:42',
      diagnostic_id: 'e-12',
      call_id: 'call-9',
    });
    expect(report.detail).toBeUndefined();
    expect(report.cause).toBeUndefined();

    const invalidReport = reportPayload({
      category: 'export-failed',
      diagnosticId: 'e-0-bad',
    });
    expect(invalidReport.diagnostic_id).toBeUndefined();

    const event = eventPayload({
      kind: 'page_error',
      errorCategory: 'save-failed',
      diagnosticId: 'e-5',
    });
    expect(event.diagnostic_id).toBe('e-5');

    const badEvent = eventPayload({
      kind: 'page_error',
      errorCategory: 'save-failed',
      diagnosticId: 'not-valid',
    });
    expect(badEvent.diagnostic_id).toBeUndefined();
  });
});
