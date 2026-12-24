// What the Android run keeps of the API gateway (kong) and PostgREST (rest): when, which method and path, and the
// status. Never a query, a header, an address or a body.
import { describe, expect, it } from 'vitest';
import { gatewayLines } from './gateway-log.ts';

const KONG =
  '172.18.0.1 - - [24/Dec/2026:08:32:29 +0000] "POST /rest/v1/rpc/record_consent?apikey=eyJhbGciOi.secret HTTP/1.1" 200 255 "https://ref.test/?token=abc" "okhttp/4.12.0"';
const REST =
  '172.18.0.5 - authenticated [24/Dec/2026:08:32:30 +0000] "POST /rpc/publish_trip HTTP/1.1" 401 - "" "Kong/3"';

describe('gateway-log', () => {
  it('keeps the time, method, path and status of a request line, and nothing else', () => {
    expect(gatewayLines(`${KONG}\n${REST}\n`)).toBe(
      '24/Dec/2026:08:32:29 +0000 POST /rest/v1/rpc/record_consent 200\n' +
        '24/Dec/2026:08:32:30 +0000 POST /rpc/publish_trip 401\n',
    );
  });

  it('drops every other line, whatever it holds', () => {
    const other = [
      '2026/12/24 07:41:36 [error] upstream failed, request: "GET /x?token=abc"',
      '24/Dec/2026:07:56:01 +0000: {"message":"bad row","details":"body"}',
      'Authorization: Bearer abc',
    ].join('\n');
    expect(gatewayLines(other)).toBe('');
  });

  it('cuts a path that carries a token of its own', () => {
    expect(
      gatewayLines(KONG.replace('/rest/v1/rpc/record_consent', '/storage/v1/x/eyJhbGciOi.pay.sig')),
    ).toBe('24/Dec/2026:08:32:29 +0000 POST /storage/v1/x/… 200\n');
  });
});
