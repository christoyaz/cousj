// The internal wake's check (design 01 §4 row 16, amended by B13a; B13b): private.call_function sends
// `x-internal-auth: v1:<unix seconds>:<hex HMAC-SHA256(secret, name ':' seconds)>` through pg_net, never the
// secret, since PUBLIC can read pg_net's queue. A function accepts the header only for its own name, only
// within WINDOW_PAST_S after the stamp (and WINDOW_FUTURE_S before it, for clock skew), and compares the MAC
// in constant time (WebCrypto's HMAC verify). A replay inside the window is accepted: the wake carries no
// data (its body is `{}`) and its effect, a claim of due rows (FOR UPDATE SKIP LOCKED) or a receipts read,
// is idempotent (the export sweep's, too: a second run removes what the first left), while two real wakes in the
// same second carry the same header (decisions log, B13b).

/** pg_net sends after the commit, within seconds; a minute covers a slow worker. */
export const WINDOW_PAST_S = 60;
export const WINDOW_FUTURE_S = 5;
/** 01 §6 row INTERNAL_FUNCTIONS_SECRET: 32+ random bytes; private.call_function refuses under 32 characters. */
export const MIN_SECRET_LENGTH = 32;

export type AuthResult = 'ok' | 'missing' | 'malformed' | 'stale' | 'bad_signature' | 'no_secret';

const HEADER = /^v1:([0-9]{1,12}):([0-9a-f]{64})$/;
const encoder = new TextEncoder();

function hexBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function hmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

/** The header private.call_function sends (for tests and the local end-to-end run). */
export async function signInternal(name: string, secret: string, seconds: number): Promise<string> {
  const mac = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret, 'sign'),
    encoder.encode(`${name}:${String(seconds)}`),
  );
  const hex = Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
  return `v1:${String(seconds)}:${hex}`;
}

export async function verifyInternal(
  header: string | null,
  name: string,
  secret: string | undefined,
  nowMs: number,
): Promise<AuthResult> {
  if (secret === undefined || secret.length < MIN_SECRET_LENGTH) return 'no_secret';
  if (header === null || header === '') return 'missing';
  const match = HEADER.exec(header);
  if (match === null) return 'malformed';
  const stamp = match[1] ?? '';
  const seconds = Number(stamp);
  const now = Math.floor(nowMs / 1000);
  if (seconds < now - WINDOW_PAST_S || seconds > now + WINDOW_FUTURE_S) return 'stale';
  const valid = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret, 'verify'),
    hexBytes(match[2] ?? ''),
    encoder.encode(`${name}:${stamp}`),
  );
  return valid ? 'ok' : 'bad_signature';
}
