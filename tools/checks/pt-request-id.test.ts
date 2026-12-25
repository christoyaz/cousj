import { describe, expect, it } from 'vitest';
import { withoutRequestId } from '../pentest/lib/request-id.ts';

const ID = '922f22bf-7411-464a-9e70-b6f2dba5a730';

describe('withoutRequestId', () => {
  it('takes the id out and keeps the rest of the body in its order', () => {
    expect(withoutRequestId(`{"code":"unauthenticated","request_id":"${ID}"}`)).toBe(
      '{"code":"unauthenticated"}',
    );
    expect(withoutRequestId(`{"request_id":"${ID}"}`)).toBe('{}');
    expect(withoutRequestId(`{"error":"not_configured","request_id":"${ID}"}`)).toBe(
      '{"error":"not_configured"}',
    );
  });

  it('leaves everything else as it is', () => {
    for (const text of [
      '{}',
      '',
      'not json',
      '[1]',
      '"x"',
      'null',
      '{"request_id":"abc"}',
      '{"request_id":7}',
      '{"code":"x"}',
    ]) {
      expect(withoutRequestId(text)).toBe(text);
    }
  });
});
