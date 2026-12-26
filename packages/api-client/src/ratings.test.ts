// B75: listPendingRatings and submitRating (03 §4.8; 05 M48). Each is one call under the caller's abort signal,
// parsed with @cousj/schemas.
import { describe, expect, it } from 'vitest';
import {
  getMyRatingSummary,
  listPendingRatings,
  submitRating,
  type RatingsClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const REQUEST = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

function rpcClient(data: unknown) {
  const sent: { name: string; args: unknown }[] = [];
  const answer: Answer = () => Promise.resolve({ data, error: null, status: 200 });
  const client: RatingsClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        sent.push({ name, args });
        return answer();
      },
    }),
  };
  return { client, sent };
}

describe('ratings', () => {
  it('lists the rides still to rate', async () => {
    const { client, sent } = rpcClient([]);
    const result = await listPendingRatings(client, new AbortController().signal);
    expect(sent).toEqual([{ name: 'list_pending_ratings', args: undefined }]);
    expect(result).toEqual({ data: [], error: null });
  });

  it('sends the stars, the tags and the key', async () => {
    const { client, sent } = rpcClient({ revealed: false, offer_report: false });
    const result = await submitRating(
      client,
      { bookingId: BOOKING, stars: 4, tags: ['punctual'], clientRequestId: REQUEST },
      new AbortController().signal,
    );
    expect(sent).toEqual([
      {
        name: 'submit_rating',
        args: {
          p_booking_id: BOOKING,
          p_stars: 4,
          p_tags: ['punctual'],
          p_client_request_id: REQUEST,
        },
      },
    ]);
    expect(result).toEqual({ data: { revealed: false, offerReport: false }, error: null });
  });

  it('takes a malformed answer as a fault', async () => {
    const { client } = rpcClient({ revealed: 'yes' });
    const result = await submitRating(
      client,
      { bookingId: BOOKING, stars: 5, tags: [], clientRequestId: REQUEST },
      new AbortController().signal,
    );
    expect(result.error?.code).toBe('unknown');
  });

  it('reads the caller’s own summary', async () => {
    const { client, sent } = rpcClient(null);
    const result = await getMyRatingSummary(client, new AbortController().signal);
    expect(sent).toEqual([{ name: 'get_my_rating_summary', args: undefined }]);
    expect(result).toEqual({ data: { on: false }, error: null });
  });
});
