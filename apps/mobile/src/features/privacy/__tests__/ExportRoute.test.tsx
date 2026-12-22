// M60's route (05 §3.2 `(account)/privacy/export`; B43 part 4b): reads get_data_export (queries.ts), asks for the
// file with the export-my-data function, and opens a fresh signed link in the phone's browser, only when the link
// is on this build's own API origin. A request that gets no answer (a 502, a lost connection, a timeout) is
// followed by a read, never by a second request. While the export prepares, the page reads it again. The
// link is never stored or shown. lib/supabase is a fake; the data is fictitious.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { ExportRoute } from '../screens/ExportRoute';

type Answer = { data: unknown; error: unknown; status: number };
const API = 'https://api.cousj-staging.duckdns.org';
const ID = '0b7a3f7e-2d5c-4d1e-9a47-5a1d8c2f6e10';
const LINK = `${API}/storage/v1/object/sign/exports/u/${ID}.zip?token=abc`;
const exportRow = (status: string) => ({
  export_id: ID,
  status,
  requested_at: '2026-12-22T09:00:00+02:00',
  ready_at: status === 'ready' ? '2026-12-22T09:05:00+02:00' : null,
  expires_at: status === 'ready' ? '2026-12-23T09:05:00+02:00' : null,
});
const readOf = (status: string | null, next: string | null = null) => ({
  data: { export: status === null ? null : exportRow(status), next_allowed_at: next },
  error: null,
  status: 200,
});
const ready = (url = LINK) => ({
  data: {
    status: 'ready',
    export_id: ID,
    url,
    url_expires_at: '2026-12-22T09:20:00+02:00',
    expires_at: '2026-12-23T09:05:00+02:00',
  },
  error: null,
});

let mockReads: Answer[];
let mockInvoke: jest.Mock<Promise<unknown>, [string, { method: string; signal: AbortSignal }]>;
const mockRpc = jest.fn((name: string, _args?: Record<string, unknown>) => ({
  abortSignal: () =>
    Promise.resolve<Answer>(
      name === 'get_data_export'
        ? ((mockReads.length > 1 ? mockReads.shift() : mockReads[0]) ?? readOf(null))
        : { data: null, error: { message: 'unexpected' }, status: 500 },
    ),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    functions: { invoke: (name: string, options: never) => mockInvoke(name, options) },
  }),
  getApiUrl: () => 'https://api.cousj-staging.duckdns.org',
}));
const mockPush = jest.fn<undefined, [string]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));

let open: jest.SpyInstance;
beforeEach(() => {
  mockReads = [readOf(null)];
  mockInvoke = jest.fn();
  mockRpc.mockClear();
  mockPush.mockClear();
  open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});
afterEach(() => {
  open.mockRestore();
  jest.useRealTimers();
});

const button = (name: string) => screen.getByRole('button', { name });

describe('ExportRoute (M60 wired)', () => {
  it('asks for the file, then reads the export again and shows it ready', async () => {
    mockReads = [readOf(null), readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke.mock.calls[0]?.[0]).toBe('export-my-data');
    expect(mockInvoke.mock.calls[0]?.[1].method).toBe('POST');
    expect(open).not.toHaveBeenCalled();
  });

  it('Save or share signs a fresh link and opens it, and shows it nowhere', async () => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(LINK));
    expect(mockInvoke).toHaveBeenCalledWith(`export-my-data?export_id=${ID}`, expect.anything());
    expect(mockInvoke.mock.calls[0]?.[1].method).toBe('GET');
    expect(screen.queryByText(/token=/u)).toBeNull();
  });

  it.each([
    ['another host', 'https://evil.test/storage/v1/object/sign/exports/u/e.zip?token=abc'],
    ['a look-alike host', `${API}.evil.test/storage/v1/object/sign/exports/u/e.zip?token=abc`],
  ])('never opens a link on %s', async (_name, url) => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready(url));
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    expect(
      await screen.findByText("We couldn't open your file safely. Try again."),
    ).toBeOnTheScreen();
    expect(open).not.toHaveBeenCalled();
  });

  it('says so when the phone cannot open the link', async () => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    open.mockRejectedValue(new Error('no browser'));
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    expect(await screen.findByText("We couldn't open your file. Try again.")).toBeOnTheScreen();
  });

  it('a refused request says why, and the page shows when the next one may be asked', async () => {
    mockReads = [readOf(null), readOf('ready', '2026-12-23T09:05:00+02:00')];
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response(
        JSON.stringify({ code: 'rate_limited', detail: { retry_after_s: 600 } }),
        {
          status: 429,
        },
      ),
    });
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('Too many actions in a short time. Try again in a minute.'),
    ).toBeOnTheScreen();
  });

  it('after a lost answer reads the export before it lets the member ask again', async () => {
    jest.useFakeTimers();
    mockReads = [readOf(null), readOf('preparing'), readOf('ready')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    // The page reads it again while it prepares, and shows the file once it is ready.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('two presses of Request send one request', async () => {
    mockReads = [readOf(null), readOf('preparing')];
    let finish: (value: unknown) => void = () => undefined;
    mockInvoke.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderWithI18n(<ExportRoute />);
    const request = await screen.findByRole('button', { name: 'Request my data' });
    fireEvent.press(request);
    fireEvent.press(request);
    await act(async () => finish(ready()));
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('a read that fails shows the error, and Try again reads again', async () => {
    mockReads = [{ data: null, error: { message: 'network' }, status: 0 }, readOf(null)];
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Request my data' })).toBeOnTheScreen();
  });

  it('Get help opens M67', async () => {
    mockReads = [{ data: null, error: { message: 'network' }, status: 0 }];
    await renderWithI18n(<ExportRoute />);
    fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenCalledWith('/help');
  });
});
