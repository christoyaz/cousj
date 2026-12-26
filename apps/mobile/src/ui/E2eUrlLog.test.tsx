// E2eUrlLog (05 §19.2 day-02; B38): the e2e build's one line under its ribbon naming the last link the app was
// asked to open, so that a phone flow can read it. It draws nothing before a link, and nothing in any other build.
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { recordOpenedUrl, resetOpenedUrl } from '../lib/open-link';
import { E2eUrlLog } from './E2eUrlLog';

const URL_A = 'https://waze.com/ul?ll=33.98000%2C35.62000&navigate=yes&utm_source=cousj';
const URL_B = 'https://www.google.com/maps/dir/?api=1&destination=33.86554%2C35.56346';

let mockE2e: boolean;
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: { appEnv: 'development', e2eBuild: mockE2e } };
    },
  },
}));

beforeEach(() => {
  mockE2e = true;
  resetOpenedUrl();
});

describe('E2eUrlLog', () => {
  it('draws nothing before a link was opened', async () => {
    await renderWithI18n(<E2eUrlLog />);
    expect(screen.queryByTestId('e2e.url-log')).toBeNull();
  });

  it('shows the last link whole, and the next one in its place', async () => {
    await renderWithI18n(<E2eUrlLog />);
    await act(() => recordOpenedUrl(URL_A));
    expect(screen.getByTestId('e2e.url-log')).toHaveTextContent(`Opened link: ${URL_A}`, {
      exact: true,
    });
    await act(() => recordOpenedUrl(URL_B));
    expect(screen.getByTestId('e2e.url-log')).toHaveTextContent(`Opened link: ${URL_B}`, {
      exact: true,
    });
  });

  it('draws nothing outside an e2e build, whatever was recorded', async () => {
    mockE2e = false;
    recordOpenedUrl(URL_A);
    await renderWithI18n(<E2eUrlLog />);
    expect(screen.queryByTestId('e2e.url-log')).toBeNull();
  });
});
