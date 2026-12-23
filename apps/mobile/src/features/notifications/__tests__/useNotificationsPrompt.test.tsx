// The just-in-time notifications sheet's decision and answers (05 §10.2 step 2, M07 as moved by S0-78): once the
// member has sent a first request or published a first trip, the sheet shows only while the phone has never been
// asked (iOS: undetermined; Android 13+ reads a fresh phone as denied but able to be asked, so the sheet keeps its own
// note of having asked) and, after a "Not now", only once 7 days have passed. "Turn on
// notifications" makes the registrar's `ask` call (channels, the phone's own prompt, then the registration);
// "Not now" never calls it and is remembered on the phone. The phone, the store and the registrar are fakes.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PushOutcome, PushPermission, PushRegistrar } from '../../../lib/push';
import { NOT_NOW_DAYS, useNotificationsPrompt } from '../useNotificationsPrompt';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => `t:${key}` }) }));
jest.mock('../../../lib/push-native', () => ({
  appPushRegistrar: () => undefined,
  expoPushPort: () => undefined,
}));

const NOW = new Date('2026-12-23T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function fixtures(permission: PushPermission, stamp: string | null = null) {
  const ask = jest.fn<Promise<PushOutcome>, [(key: string) => string]>(() =>
    Promise.resolve({ kind: 'registered' }),
  );
  const registrar = { ask } as unknown as PushRegistrar;
  const getPermission = jest.fn(() => Promise.resolve(permission));
  const port = { getPermission };
  const saved = new Map<string, string>();
  if (stamp !== null) saved.set('notif_prompt:not_now_at', stamp);
  const store = {
    get: jest.fn((key: string) => Promise.resolve(saved.get(key) ?? null)),
    set: jest.fn((key: string, value: string) => {
      saved.set(key, value);
      return Promise.resolve();
    }),
  };
  return { registrar, ask, port, getPermission, store, saved };
}
const UNDETERMINED: PushPermission = { status: 'undetermined', canAskAgain: true };

function mount(f: ReturnType<typeof fixtures>, show = true) {
  return renderHook(
    ({ on }: { on: boolean }) =>
      useNotificationsPrompt({
        show: on,
        registrar: f.registrar,
        port: f.port,
        store: f.store,
        now: () => NOW,
      }),
    { initialProps: { on: show } },
  );
}

describe('useNotificationsPrompt: when the sheet is due', () => {
  it('opens when asked to show and the phone has never been asked', async () => {
    const f = fixtures(UNDETERMINED);
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it('stays closed, and asks nothing, until asked to show', async () => {
    const f = fixtures(UNDETERMINED);
    const { result } = await mount(f, false);
    expect(result.current.visible).toBe(false);
    expect(f.getPermission).not.toHaveBeenCalled();
  });

  it('stays closed when notifications are already on, or the phone cannot be asked again (M64 handles that)', async () => {
    for (const permission of [
      { status: 'granted', canAskAgain: true },
      { status: 'granted', canAskAgain: false },
      { status: 'denied', canAskAgain: false },
    ] as const) {
      const f = fixtures(permission);
      const { result } = await mount(f);
      await waitFor(() => expect(f.getPermission).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(f.store.get).not.toHaveBeenCalled();
      expect(result.current.visible).toBe(false);
    }
  });

  it('opens on a fresh Android 13+ phone, which reads as denied but able to be asked', async () => {
    const f = fixtures({ status: 'denied', canAskAgain: true });
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it('does not open again once Turn on asked the phone (a refusal reads like a fresh phone on Android)', async () => {
    const f = fixtures({ status: 'denied', canAskAgain: true });
    const first = await mount(f);
    await waitFor(() => expect(first.result.current.visible).toBe(true));
    await act(async () => {
      await first.result.current.turnOn();
    });
    expect(f.saved.get('notif_prompt:asked')).toBe('1');
    const second = await mount(f);
    await waitFor(() => expect(f.getPermission).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(second.result.current.visible).toBe(false);
  });

  it('stays closed within 7 days of a Not now, and opens again after', async () => {
    const recent = fixtures(UNDETERMINED, String(NOW.getTime() - (NOT_NOW_DAYS * DAY - 1000)));
    const first = await mount(recent);
    await waitFor(() => expect(recent.store.get).toHaveBeenCalled());
    expect(first.result.current.visible).toBe(false);
    const old = fixtures(UNDETERMINED, String(NOW.getTime() - NOT_NOW_DAYS * DAY));
    const second = await mount(old);
    await waitFor(() => expect(second.result.current.visible).toBe(true));
  });

  it('stays closed when the phone cannot say, never failing the page', async () => {
    const f = fixtures(UNDETERMINED);
    f.getPermission.mockRejectedValue(new Error('no module'));
    const { result } = await mount(f);
    await waitFor(() => expect(f.getPermission).toHaveBeenCalled());
    expect(result.current.visible).toBe(false);
  });

  it('decides once: a later render does not open it again after an answer', async () => {
    const f = fixtures(UNDETERMINED);
    const { result, rerender } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      await result.current.notNow();
    });
    await rerender({ on: false });
    await rerender({ on: true });
    expect(result.current.visible).toBe(false);
    expect(f.getPermission).toHaveBeenCalledTimes(1);
  });
});

describe('useNotificationsPrompt: the answers', () => {
  it('Turn on notifications makes the registrar ask, with a translator, and closes', async () => {
    const f = fixtures(UNDETERMINED);
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      await result.current.turnOn();
    });
    expect(f.ask).toHaveBeenCalledTimes(1);
    expect(f.ask.mock.calls[0]?.[0]('push.channel.messages')).toBe('t:push.channel.messages');
    expect(result.current.visible).toBe(false);
    expect(result.current.busy).toBe(false);
    // Only the note that the phone was asked; a Not now would have stamped its own key.
    expect([...f.saved.keys()]).toEqual(['notif_prompt:asked']);
  });

  it('still asks the phone when the note of having asked cannot be kept', async () => {
    const f = fixtures(UNDETERMINED);
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    f.store.set.mockRejectedValue(new Error('full'));
    await act(async () => {
      await result.current.turnOn();
    });
    expect(f.ask).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(false);
  });

  it('shows the sheet as busy while the phone is being asked, and a second tap asks nothing', async () => {
    const f = fixtures(UNDETERMINED);
    let finish: (value: PushOutcome) => void = () => undefined;
    f.ask.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.turnOn();
      await result.current.turnOn();
    });
    expect(result.current.busy).toBe(true);
    expect(f.ask).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ kind: 'registered' });
      await first;
    });
    expect(result.current.busy).toBe(false);
  });

  it('closes even when asking fails; the inbox still works', async () => {
    const f = fixtures(UNDETERMINED);
    f.ask.mockRejectedValue(new Error('boom'));
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      await result.current.turnOn();
    });
    expect(result.current.visible).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it('Not now never asks the phone, and is remembered', async () => {
    const f = fixtures(UNDETERMINED);
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      await result.current.notNow();
    });
    expect(f.ask).not.toHaveBeenCalled();
    expect(f.saved.get('notif_prompt:not_now_at')).toBe(String(NOW.getTime()));
    expect(result.current.visible).toBe(false);
  });

  it('Not now still closes when the phone cannot keep the note', async () => {
    const f = fixtures(UNDETERMINED);
    f.store.set.mockRejectedValue(new Error('full'));
    const { result } = await mount(f);
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      await result.current.notNow();
    });
    expect(result.current.visible).toBe(false);
  });
});
