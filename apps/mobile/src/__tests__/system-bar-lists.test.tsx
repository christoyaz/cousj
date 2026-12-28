// Pages whose list runs to the phone's bottom edge: with three-button navigation (48 dp) the system's buttons lie
// over it, so the list's own end padding must reach above them, or its last row stays covered (PR 1305).
import { screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { InboxScreen } from '../features/notifications/screens/InboxScreen';
import { NotificationPreferencesScreen } from '../features/settings/screens/NotificationPreferencesScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { renderWithI18n } from '../test/render';

const BAR = 48;
const UNDER_BAR = {
  ...safeArea.initialWindowMetrics,
  insets: { ...safeArea.initialWindowMetrics.insets, bottom: BAR },
};
const noop = () => undefined;

async function endPadding(page: React.ReactElement): Promise<number> {
  await renderWithI18n(<SafeAreaProvider initialMetrics={UNDER_BAR}>{page}</SafeAreaProvider>);
  let found = 0;
  const visit = (node: ReturnType<typeof screen.toJSON>) => {
    if (node === null || typeof node === 'string') return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.type === 'RCTScrollView') {
      const style = node.props['contentContainerStyle'] as ViewStyle | undefined;
      found = Number(StyleSheet.flatten(style)?.paddingBottom ?? 0);
    }
    node.children?.forEach((child) => visit(child as never));
  };
  visit(screen.toJSON());
  return found;
}

describe('the last row of a list stays above the system bar', () => {
  it('in the notification list', async () => {
    const row = {
      id: '00000000-0000-4000-8000-000000000001',
      type: 'request.declined',
      ctx: { date: '2026-10-12', campus_code: 'CST', direction: 'to_campus' },
      createdAt: new Date('2026-10-12T04:00:00Z'),
      readAt: null,
    } as never;
    const page = (
      <InboxScreen
        state={{ kind: 'ready', notifications: [row] }}
        now={new Date('2026-10-12T05:00:00Z')}
        campusCodes={{} as never}
        onSeen={noop}
        onOpen={noop}
        onHelp={noop}
      />
    );
    expect(await endPadding(page)).toBeGreaterThanOrEqual(BAR);
  });

  it('in Settings', async () => {
    const page = (
      <SettingsScreen
        notifications="on"
        location="on"
        navApp={null}
        android
        onOpenPhoneSettings={noop}
        onChooseNavApp={noop}
        onOpen={noop}
        onBack={noop}
      />
    );
    expect(await endPadding(page)).toBeGreaterThanOrEqual(BAR);
  });

  it('in the notification types', async () => {
    const page = (
      <NotificationPreferencesScreen
        query={{ status: 'loading' } as never}
        saving={false}
        saveFailed={false}
        onChange={noop}
        onRetry={noop}
        onBack={noop}
        onHelp={noop}
      />
    );
    expect(await endPadding(page)).toBeGreaterThanOrEqual(BAR);
  });
});
