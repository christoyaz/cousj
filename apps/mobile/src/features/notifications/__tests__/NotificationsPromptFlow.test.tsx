// The whole sheet with nothing replaced but the phone, the store and the registrar: due, drawn, and "Turn on
// notifications" really makes the registrar's `ask` call (the call that shows the phone's own prompt and registers
// the token). Nothing else in the app calls `ask`, so without this sheet push is never turned on for anyone.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { PushOutcome, PushRegistrar } from '../../../lib/push';
import { renderWithI18n } from '../../../test/render';
import { NotificationsPromptHost } from '../NotificationsPromptHost';

jest.mock('../../../lib/push-native', () => ({
  appPushRegistrar: () => undefined,
  expoPushPort: () => undefined,
}));

function parts() {
  const ask = jest.fn<Promise<PushOutcome>, [(key: string) => string]>(() =>
    Promise.resolve({ kind: 'registered' }),
  );
  return {
    ask,
    registrar: { ask } as unknown as PushRegistrar,
    port: {
      getPermission: () => Promise.resolve({ status: 'undetermined', canAskAgain: true } as const),
    },
    store: new Map<string, string>(),
  };
}

function storeOf(map: Map<string, string>) {
  return {
    get: (key: string) => Promise.resolve(map.get(key) ?? null),
    set: (key: string, value: string) => {
      map.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('the notifications sheet, end to end', () => {
  it('Turn on notifications makes the registrar ask, with the channel names in the member language', async () => {
    const p = parts();
    await renderWithI18n(
      <NotificationsPromptHost
        show
        context="request"
        name="Karim Haddad"
        registrar={p.registrar}
        port={p.port}
        store={storeOf(p.store)}
      />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(p.ask).toHaveBeenCalledTimes(1));
    expect(p.ask.mock.calls[0]?.[0]('push.channel.messages')).toBe('Messages');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Turn on notifications' })).toBeNull(),
    );
  });

  it('Not now does not ask the phone, and the sheet does not come back within a week', async () => {
    const p = parts();
    const props = {
      show: true,
      context: 'publish',
      registrar: p.registrar,
      port: p.port,
      store: storeOf(p.store),
    } as const;
    const first = await renderWithI18n(<NotificationsPromptHost {...props} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    expect(p.ask).not.toHaveBeenCalled();
    await waitFor(() => expect(p.store.size).toBe(1));
    await first.unmount();
    await renderWithI18n(<NotificationsPromptHost {...props} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('button', { name: 'Turn on notifications' })).toBeNull();
  });
});
