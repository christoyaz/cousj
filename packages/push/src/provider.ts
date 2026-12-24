// The PushProvider interface (design 01 AR-8, §10.1; B13b): `send(batch) → tickets`, `receipts(ids)`. The
// shapes follow Expo's push API (https://docs.expo.dev/push-notifications/sending-notifications/): a ticket
// per message in the order sent, then a receipt per ticket id. A message carries only a generic text and
// `{type, id}` ids for the deep link, never a name, a place, an amount or a message text (03 §3.20).

/** Expo accepts at most 100 messages per send request [V]. */
export const MAX_SEND = 100;
/** Expo accepts at most 1,000 ticket ids per receipts request [V]. */
export const MAX_RECEIPTS = 1000;

export interface PushMessage {
  to: string;
  /** The short heading of the lock-screen text (05 S0-122); never a name, a place or an amount. */
  title?: string;
  body: string;
  data: Record<string, string>;
  priority: 'default' | 'normal' | 'high';
  /** The Android channel the app made for this kind of push (05 §10.2 step 1); iOS ignores it. */
  channelId?: string;
}

/** An error ticket or receipt names Expo's code in `details.error` (DeviceNotRegistered, MessageRateExceeded…). */
export type PushTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export type PushReceipt =
  { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

/**
 * A request that failed as a whole: `code` is a short machine code (`http_503`, `network`, …), never the
 * response text, and `retryable` says whether a later attempt may succeed (network, 429, 5xx; 03 §3.20 step 4).
 */
export class PushSendError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, retryable: boolean) {
    super(code);
    this.name = 'PushSendError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface PushProvider {
  /** One ticket per message, in order; at most MAX_SEND messages. Throws PushSendError. */
  send(batch: readonly PushMessage[]): Promise<PushTicket[]>;
  /** The receipts Expo has for these ticket ids; at most MAX_RECEIPTS. Throws PushSendError. */
  receipts(ids: readonly string[]): Promise<Record<string, PushReceipt>>;
}

/** The ticket and receipt error codes after which a token is dead: Expo says stop sending to it [V]. */
export const DEAD_TOKEN = 'DeviceNotRegistered';
/** A ticket error worth a later attempt (Expo: back off and retry) [V]. */
export const RETRYABLE_TICKET_ERRORS: ReadonlySet<string> = new Set(['MessageRateExceeded']);

/** The code of an error ticket or receipt, as one safe token (`unknown` when Expo gave none). */
export function errorCode(entry: { details?: { error?: string } }): string {
  const code = entry.details?.error;
  return typeof code === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(code) ? code : 'unknown';
}
