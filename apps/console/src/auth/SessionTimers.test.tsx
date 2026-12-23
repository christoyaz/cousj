// The console's session timers (design 06 §4.4): a dialog after 13 minutes without pointerdown or keydown and a
// local sign-out at 15 (`reason=idle`), and a sign-out 8 hours after the staff session started (`reason=expired`),
// whatever the activity. The clock is checked every second against Date.now(), so a laptop that slept past a limit
// signs out at the next tick. Queried by role and name (09 §4.10).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from './AuthProvider';
import { fakeAuth } from './test-auth';
import { consoleI18n } from '../i18n';
import { SessionTimers } from './SessionTimers';

const t = consoleI18n.t.bind(consoleI18n);
const MIN = 60_000;
const HOUR = 60 * MIN;
const START = new Date('2026-12-23T08:00:00Z');

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function mount(over: { startedAt?: string | null; endLocal?: () => Promise<void> } = {}) {
  const endLocal = vi.fn(over.endLocal ?? (() => Promise.resolve()));
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <>
            <SessionTimers />
            <input
              data-testid="child"
              onKeyDown={(event) => {
                event.stopPropagation();
              }}
              onPointerDown={(event) => {
                event.stopPropagation();
              }}
            />
          </>
        ),
      },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: ['/'] },
  );
  const view = render(
    <I18nextProvider i18n={consoleI18n}>
      <AuthContext.Provider
        value={fakeAuth({
          endLocal,
          startedAt: over.startedAt === undefined ? START.toISOString() : over.startedAt,
        })}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </I18nextProvider>,
  );
  return { endLocal, router, view };
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const dialog = () => screen.queryByRole('dialog', { name: t('console.session.idle.title') });
const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
  });
  vi.setSystemTime(START);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the idle timeout', () => {
  it('shows the dialog at 13 minutes and signs out at 15 with the idle reason', async () => {
    const { endLocal } = mount();
    await advance(13 * MIN - 2000);
    expect(dialog()).toBeNull();
    await advance(3000);
    expect(dialog()).not.toBeNull();
    expect(endLocal).not.toHaveBeenCalled();
    await advance(2 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=idle');
    expect(dialog()).toBeNull();
  });

  it.each(['pointerdown', 'keydown'])('%s starts the 15 minutes again', async (type) => {
    const { endLocal } = mount();
    await advance(12 * MIN);
    fireEvent(document.body, new Event(type, { bubbles: true }));
    await advance(12 * MIN);
    expect(dialog()).toBeNull();
    expect(endLocal).not.toHaveBeenCalled();
    await advance(2 * MIN);
    expect(dialog()).not.toBeNull();
  });

  it('ignores other events: a mouse move or a scroll is not activity', async () => {
    const { endLocal } = mount();
    await advance(12 * MIN);
    fireEvent.mouseMove(document.body);
    fireEvent.scroll(document.body);
    await advance(3 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
  });

  it('"Stay signed in" closes the dialog and starts the 15 minutes again', async () => {
    const { endLocal } = mount();
    await advance(13 * MIN + 1000);
    fireEvent.click(screen.getByRole('button', { name: t('console.session.idle.stay') }));
    expect(dialog()).toBeNull();
    await advance(14 * MIN);
    expect(endLocal).not.toHaveBeenCalled();
    await advance(2 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
  });

  it('after "Stay signed in" keys count again and the warning can come back', async () => {
    const { endLocal } = mount();
    await advance(13 * MIN + 1000);
    fireEvent.click(screen.getByRole('button', { name: t('console.session.idle.stay') }));
    await advance(10 * MIN);
    fireEvent.keyDown(document.body);
    await advance(12 * MIN);
    expect(dialog()).toBeNull();
    await advance(2 * MIN);
    expect(dialog()).not.toBeNull();
    expect(endLocal).not.toHaveBeenCalled();
  });

  it('does not revive an idle limit that passed while the computer slept (a key before the next tick)', async () => {
    const { endLocal } = mount();
    await advance(MIN);
    vi.setSystemTime(new Date(Date.now() + 60 * MIN));
    fireEvent.keyDown(document.body);
    await advance(5000);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=idle');
  });

  it('does not revive it with "Stay signed in" either', async () => {
    const { endLocal } = mount();
    await advance(13 * MIN + 1000);
    vi.setSystemTime(new Date(Date.now() + 60 * MIN));
    fireEvent.click(screen.getByRole('button', { name: t('console.session.idle.stay') }));
    await advance(5000);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=idle');
  });

  it.each(['keyDown', 'pointerDown'] as const)(
    'counts a %s that a page element stops from bubbling (the listeners are on capture)',
    async (event) => {
      const { endLocal } = mount();
      await advance(12 * MIN);
      fireEvent[event](screen.getByTestId('child'));
      await advance(14 * MIN);
      expect(endLocal).not.toHaveBeenCalled();
    },
  );

  it('Escape closes the dialog as "Stay signed in"; a click outside does not close it', async () => {
    const { endLocal } = mount();
    await advance(13 * MIN + 1000);
    await advance(1000);
    fireEvent.pointerDown(document.body);
    fireEvent.pointerUp(document.body);
    fireEvent.click(document.body);
    await advance(1000);
    expect(dialog()).not.toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await advance(1000);
    expect(dialog()).toBeNull();
    await advance(14 * MIN);
    expect(endLocal).not.toHaveBeenCalled();
  });

  it('does not count keys or clicks made while the dialog is open', async () => {
    const { endLocal, router } = mount();
    await advance(13 * MIN + 1000);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    fireEvent.pointerDown(document.body);
    await advance(2 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=idle');
    expect(router.state.historyAction).toBe('REPLACE');
  });
});

describe('the absolute lifetime', () => {
  it('signs out 8 hours after the session started, however busy the person is', async () => {
    const { endLocal } = mount();
    for (let minutes = 0; minutes < 8 * 60 - 1; minutes += 1) {
      fireEvent.keyDown(document.body);
      await advance(MIN);
    }
    expect(endLocal).not.toHaveBeenCalled();
    await advance(2 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=expired');
  });

  it('counts from the start of the session, not from the page load', async () => {
    const { endLocal } = mount({
      startedAt: new Date(START.getTime() - (8 * HOUR - 30_000)).toISOString(),
    });
    await advance(29_000);
    expect(endLocal).not.toHaveBeenCalled();
    await advance(2000);
    expect(where()).toBe('/login?reason=expired');
  });

  it('signs out at the next tick when the computer slept past the limit', async () => {
    const { endLocal } = mount();
    vi.setSystemTime(new Date(START.getTime() + 9 * HOUR));
    await advance(1000);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=expired');
  });

  it('reads the expired reason when both limits are past', async () => {
    mount();
    vi.setSystemTime(new Date(START.getTime() + 9 * HOUR));
    await advance(1000);
    expect(where()).toBe('/login?reason=expired');
  });

  it('treats a start time it cannot read as expired', async () => {
    mount({ startedAt: 'not a date' });
    await advance(1000);
    expect(where()).toBe('/login?reason=expired');
  });
});

describe('signing out', () => {
  it('signs out once, however many ticks follow', async () => {
    const { endLocal } = mount();
    await advance(20 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
  });

  it('goes to the sign-in page at once, without waiting for the server', async () => {
    const { endLocal } = mount({ endLocal: () => new Promise<void>(() => undefined) });
    await advance(15 * MIN);
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(where()).toBe('/login?reason=idle');
  });

  it('goes to the sign-in page even when the sign-out call throws', async () => {
    mount({ endLocal: () => Promise.reject(new Error('down')) });
    await advance(15 * MIN);
    expect(where()).toBe('/login?reason=idle');
  });

  it('does nothing when no staff session has started', async () => {
    const { endLocal } = mount({ startedAt: null });
    await advance(9 * HOUR);
    expect(endLocal).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('stops watching when it unmounts', async () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    const { endLocal, view } = mount();
    view.unmount();
    expect(remove).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function), true);
    await advance(9 * HOUR);
    expect(endLocal).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
