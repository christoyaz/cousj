// The notifications sheet as a member sees it (05 M07 as moved by S0-78, S0-95, S0-103): over M26 after the first
// request is sent, with the driver's name; over M21 at the first publish. "Turn on notifications" / "Not now".
// The hook is a fake here; its own test proves when it opens and that Turn on makes the registrar ask.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { NotificationsPromptHost } from '../NotificationsPromptHost';

const mockTurnOn = jest.fn();
const mockNotNow = jest.fn();
let mockState = { visible: true, busy: false };
jest.mock('../useNotificationsPrompt', () => ({
  useNotificationsPrompt: jest.fn(() => ({
    ...mockState,
    turnOn: mockTurnOn,
    notNow: mockNotNow,
  })),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { visible: true, busy: false };
});

describe('NotificationsPromptHost', () => {
  it('asks "Get told when <driver> answers" over a sent request', async () => {
    await renderWithI18n(<NotificationsPromptHost show context="request" name="Karim Haddad" />);
    expect(
      screen.getByRole('header', { name: 'Get told when Karim Haddad answers' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/Lock-screen notifications never show names or places/u),
    ).toBeOnTheScreen();
  });

  it('asks "Get told when someone asks for a seat" over a first publish', async () => {
    await renderWithI18n(<NotificationsPromptHost show context="publish" />);
    expect(
      screen.getByRole('header', { name: 'Get told when someone asks for a seat' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/You can change this in Settings/u)).toBeOnTheScreen();
  });

  it('Turn on notifications and Not now go to the hook', async () => {
    await renderWithI18n(<NotificationsPromptHost show context="publish" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(mockTurnOn).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(mockNotNow).toHaveBeenCalledTimes(1);
  });

  it('draws nothing while the hook says it is not due', async () => {
    mockState = { visible: false, busy: false };
    await renderWithI18n(<NotificationsPromptHost show context="publish" />);
    expect(screen.queryByRole('button', { name: 'Turn on notifications' })).toBeNull();
  });
});
