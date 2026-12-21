// M29 for the passenger, an invite to answer (B32 part 4; 05 M29; 03 §4.5, DL-13): the pickup range comes from the
// passenger's own invite quote (trip-quote's invite mode), so until the quote is in the line says so and Accept
// waits; a refused quote shows its error and Try again; Accept sends the shown quote's id and never the late-risk
// acknowledgement (the driver gave it when inviting); route_changed or quote_expired asks for a new quote and says
// the trip changed (S-STALE). Decline needs no quote. Fakes only, fictitious personas.
import type { RpcResult } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import type { AppError } from '../../../lib/errors';
import { InviteAnswer, type AcceptWithQuote, type InviteToQuote } from '..';
import type { InviteQuoteView, InviteQuoter } from '../insert-quote';

const KARIM: InviteToQuote = {
  kind: 'invite',
  id: 'inv-1',
  otherMember: { name: 'Karim Haddad', verified: true },
  trip: {
    departureAt: '2026-10-12T04:20:00Z',
    campusCode: 'CST',
    campus: 'CST Mar Roukoz',
    direction: 'to_campus',
  },
  arrivesBy: '2026-10-12T04:55:00Z',
  note: 'I pass by Jal el Dib',
};
const FROM_CAMPUS: InviteToQuote = {
  ...KARIM,
  trip: { ...KARIM.trip, direction: 'from_campus' },
};

const QUOTE: InviteQuoteView = {
  quoteId: 'q-1',
  pickupWindow: { from: '2026-10-12T04:39:00Z', to: '2026-10-12T04:43:00Z' },
};

function deferred() {
  const asks: { answer(r: RpcResult<InviteQuoteView>): void }[] = [];
  const quoter: InviteQuoter = () => new Promise((resolve) => asks.push({ answer: resolve }));
  return { quoter, asks };
}
function nth<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no entry ${String(i)}`);
  return item;
}
const ok = (quote: InviteQuoteView): RpcResult<InviteQuoteView> => ({ data: quote, error: null });
const button = (name: string) => screen.getByRole('button', { name });

async function open(
  accept: jest.Mock<Promise<AppError | null>, [AcceptWithQuote]> = jest.fn<
    Promise<AppError | null>,
    [AcceptWithQuote]
  >(() => Promise.resolve(null)),
  invite: InviteToQuote = KARIM,
) {
  const { quoter, asks } = deferred();
  const onDecline = jest.fn();
  await renderWithI18n(
    <InviteAnswer invite={invite} quoter={quoter} accept={accept} onDecline={onDecline} />,
  );
  return { asks, accept, onDecline };
}

describe('M29 for an invite, with the passenger’s invite quote (B32)', () => {
  it('says the pickup time is being worked out; Accept waits, Decline does not', async () => {
    const { asks, accept, onDecline } = await open();
    expect(screen.getByText('Working out your pickup time')).toBeOnTheScreen();
    expect(screen.getByText('I pass by Jal el Dib', { exact: false })).toBeOnTheScreen();
    expect(button('Accept')).toBeDisabled();
    await fireEvent.press(button('Accept'));
    expect(accept).not.toHaveBeenCalled();
    await fireEvent.press(button('Decline'));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(asks).toHaveLength(1);
  });

  it('shows the pickup range from the quote and accepts with its id, never the late-risk answer', async () => {
    const { asks, accept } = await open();
    await act(() => {
      nth(asks, 0).answer(ok(QUOTE));
    });
    // The window is the server's (UTC+3 in October: 07:39 – 07:43); the promise 07:55 stays the arrival.
    expect(
      visibleTexts().some((text) => /^Pickup 07:39.+07:43 · arrives by 07:55$/u.test(text)),
    ).toBe(true);
    expect(screen.queryByText('Working out your pickup time')).toBeNull();
    await fireEvent.press(button('Accept'));
    expect(accept).toHaveBeenCalledWith({ routeQuoteId: 'q-1', ackLateRisk: false });
  });

  it('never shows an Accept anyway: the late-risk answer is the driver’s, given when inviting', async () => {
    const { asks, accept } = await open();
    await act(() => {
      nth(asks, 0).answer(ok(QUOTE));
    });
    await fireEvent.press(button('Accept'));
    expect(screen.queryByRole('button', { name: 'Accept anyway' })).toBeNull();
    expect(accept).toHaveBeenCalledWith({ routeQuoteId: 'q-1', ackLateRisk: false });
  });

  it('from the campus says when the car leaves, with no pickup range', async () => {
    const { asks } = await open(undefined, FROM_CAMPUS);
    await act(() => {
      nth(asks, 0).answer(ok({ ...QUOTE, pickupWindow: null }));
    });
    expect(visibleTexts().some((text) => text.includes('Pickup'))).toBe(false);
    expect(visibleTexts().some((text) => text.includes('Leaves CST'))).toBe(true);
  });

  it('shows a refused quote’s error with Try again, which asks again', async () => {
    const { asks } = await open();
    await act(() => {
      nth(asks, 0).answer({
        data: null,
        error: { code: 'seat_unavailable', params: {}, hint: 'errors.seat_unavailable' },
      });
    });
    expect(button('Accept')).toBeDisabled();
    await fireEvent.press(button('Try again'));
    expect(asks).toHaveLength(2);
  });

  it('route_changed asks for a new quote and says the trip changed (S-STALE)', async () => {
    const accept = jest.fn<Promise<AppError | null>, [AcceptWithQuote]>(() =>
      Promise.resolve({ code: 'route_changed', params: {} }),
    );
    const { asks } = await open(accept);
    await act(() => {
      nth(asks, 0).answer(ok(QUOTE));
    });
    await fireEvent.press(button('Accept'));
    expect(
      await screen.findByText(
        'This trip changed while you were looking. Here is the latest version.',
      ),
    ).toBeOnTheScreen();
    expect(asks).toHaveLength(2);
  });

  it('shows another refusal above the bar and lets the passenger answer again', async () => {
    const accept = jest.fn<Promise<AppError | null>, [AcceptWithQuote]>(() =>
      Promise.resolve({ code: 'booking_conflict', params: {} }),
    );
    const { asks } = await open(accept);
    await act(() => {
      nth(asks, 0).answer(ok(QUOTE));
    });
    await fireEvent.press(button('Accept'));
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    expect(button('Accept')).toBeEnabled();
  });
});
