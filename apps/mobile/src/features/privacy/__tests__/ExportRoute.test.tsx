// M60's route (05 §3.2 `(account)/privacy/export`; B43 part 4b): reads get_data_export (queries.ts), asks for the
// file with the export-my-data function, and downloads a fresh signed link's file for the share sheet, only when the link
// is on this build's own API origin. A request that gets no answer (a 502, a lost connection, a timeout) is
// followed by a read, never by a second request. While the export prepares, the page reads it again. The
// link is never stored or shown. lib/supabase is a fake; the data is fictitious.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState, Linking, Platform, type AppStateStatus } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { ExportRoute } from '../screens/ExportRoute';

type Answer = { data: unknown; error: unknown; status: number };
const API = 'https://api.cousj-staging.duckdns.org';
const ID = '0b7a3f7e-2d5c-4d1e-9a47-5a1d8c2f6e10';
const LINK = `${API}/storage/v1/object/sign/exports/u/${ID}.zip?token=abc`;
// Times follow the clock (a fixed date went past and failed the run): requested 1 h ago, ready 55 min ago, the file
// kept 23 h from now, the signed link 15 min from now.
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const HOUR = 3_600_000;
const exportRow = (status: string) => ({
  export_id: ID,
  status,
  requested_at: iso(-HOUR),
  ready_at: status === 'ready' ? iso(-55 * 60_000) : null,
  expires_at: status === 'ready' ? iso(23 * HOUR) : null,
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
    url_expires_at: iso(15 * 60_000),
    expires_at: iso(23 * HOUR),
  },
  error: null,
});

let mockReads: Answer[];
type Invoke = (name: string, options: { method: string; signal: AbortSignal }) => Promise<unknown>;
let mockInvoke: jest.MockedFunction<Invoke>;
// While a gate is set, the reads that start answer only once it opens (a slow read).
let mockGate: Promise<void> | null = null;
// A read takes this long to answer.
let mockDelay = 0;
const mockRpc = jest.fn((name: string) => ({
  abortSignal: () => {
    const answer: Answer =
      name === 'get_data_export'
        ? ((mockReads.length > 1 ? mockReads.shift() : mockReads[0]) ?? readOf(null))
        : { data: null, error: { message: 'unexpected' }, status: 500 };
    const later =
      mockDelay === 0
        ? Promise.resolve(answer)
        : new Promise<Answer>((resolve) => setTimeout(() => resolve(answer), mockDelay));
    return mockGate === null ? later : mockGate.then(() => later);
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => mockRpc(name),
    functions: { invoke: (name: string, options: never) => mockInvoke(name, options) },
  }),
  getApiUrl: () => 'https://api.cousj-staging.duckdns.org',
}));
// The page reads a preparing export again after 20 ms here, not 8 s.
jest.mock('../export-timing', () => ({ EXPORT_POLL_MS: 20, EXPORT_REQUEST_TIMEOUT_MS: 60_000 }));
const mockPush = jest.fn<undefined, [string]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));

// The two native modules, faked: the download writes nothing, the share sheet is a promise the case controls.
const mockDownload = jest.fn<Promise<{ uri: string }>, [string, unknown, unknown]>();
const mockFiles: string[] = [];
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return mockFiles.some((f) => f.startsWith(this.uri));
    }
    create() {}
    delete() {
      mockFiles.splice(0, mockFiles.length, ...mockFiles.filter((f) => !f.startsWith(this.uri)));
    }
  }
  class File extends Directory {
    static downloadFileAsync = (url: string, to: unknown, options: unknown) =>
      mockDownload(url, to, options);
  }
  return { Directory, File, Paths: { cache: { uri: 'file:///cache' } } };
});
const mockShare = jest.fn<Promise<void>, [string, unknown]>();
jest.mock('expo-sharing', () => ({
  shareAsync: (uri: string, options: unknown) => mockShare(uri, options),
}));
const FILE = expect.stringMatching(
  /^file:\/\/\/cache\/export\/\d+\/cousj-data\.zip$/u,
) as unknown as string;
// A file of the cache that is not the export's.
const OTHER = 'file:///cache/http-cache/a';
const LEFT = 'file:///cache/export/1/cousj-data.zip';
const os = Platform.OS;

let open: jest.SpyInstance;
beforeEach(() => {
  mockReads = [readOf(null)];
  mockGate = null;
  mockDelay = 0;
  mockInvoke = jest.fn<ReturnType<Invoke>, Parameters<Invoke>>();
  mockRpc.mockClear();
  mockPush.mockClear();
  open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  mockFiles.length = 0;
  mockFiles.push(OTHER);
  mockDownload.mockReset().mockImplementation((_url, to) => {
    const { uri } = to as { uri: string };
    mockFiles.push(uri);
    return Promise.resolve({ uri });
  });
  // The share sheet can only open a file that is there.
  mockShare
    .mockReset()
    .mockImplementation((uri) =>
      mockFiles.includes(uri) ? Promise.resolve() : Promise.reject(new Error('no such file')),
    );
  Platform.OS = 'ios';
});
afterEach(() => {
  open.mockRestore();
  Platform.OS = os;
});

describe('ExportRoute (M60 wired)', () => {
  it('asks for the file, then reads the export again and shows it ready', async () => {
    mockReads = [readOf(null), readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke.mock.calls[0]?.[0]).toBe('export-my-data');
    expect(mockInvoke.mock.calls[0]?.[1].method).toBe('POST');
    expect(open).not.toHaveBeenCalled();
  });

  it('Save or share signs a fresh link, downloads it, opens the share sheet and keeps no copy', async () => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith(
        FILE,
        expect.objectContaining({ mimeType: 'application/zip' }),
      ),
    );
    expect(mockDownload.mock.calls[0]?.[0]).toBe(LINK);
    await waitFor(() => expect(mockFiles).toEqual([OTHER]));
    // The link itself never leaves the app: no browser, and no share of the link.
    expect(open).not.toHaveBeenCalled();
    expect(mockInvoke).toHaveBeenCalledWith(`export-my-data?export_id=${ID}`, expect.anything());
    expect(mockInvoke.mock.calls[0]?.[1].method).toBe('GET');
    expect(screen.queryByText(/token=/u)).toBeNull();
  });

  it.each([
    ['another host', 'https://evil.test/storage/v1/object/sign/exports/u/e.zip?token=abc'],
    ['a look-alike host', `${API}.evil.test/storage/v1/object/sign/exports/u/e.zip?token=abc`],
  ])('never downloads a link on %s', async (_name, url) => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready(url));
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    expect(
      await screen.findByText("We couldn't open your file safely. Try again."),
    ).toBeOnTheScreen();
    expect(open).not.toHaveBeenCalled();
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it.each(
    (['ios', 'android'] as const).flatMap((phone) => [
      [
        phone,
        'the download fails',
        () => mockDownload.mockRejectedValue(new Error('404')),
      ] as const,
      [
        phone,
        'the share sheet cannot open',
        () => mockShare.mockRejectedValue(new Error('no sheet')),
      ] as const,
    ]),
  )('on %s says so, and keeps no copy, when %s', async (phone, _name, fail) => {
    Platform.OS = phone;
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    fail();
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    expect(await screen.findByText("We couldn't open your file. Try again.")).toBeOnTheScreen();
    expect(mockFiles).toEqual([OTHER]);
  });

  it('on Android keeps the copy for the app that was chosen, until the next visit to the page', async () => {
    Platform.OS = 'android';
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    const view = await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    await waitFor(() => expect(mockShare).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mockFiles).toEqual([OTHER, FILE]);
    await view.unmount();
    await renderWithI18n(<ExportRoute />);
    await waitFor(() => expect(mockFiles).toEqual([OTHER]));
  });

  it('on Android removes the last copy at the next export', async () => {
    Platform.OS = 'android';
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    const share = await screen.findByRole('button', { name: 'Save or share' });
    await fireEvent.press(share);
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1));
    // The folder is named after the clock: let it move on.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fireEvent.press(share);
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(2));
    expect(mockFiles).toEqual([OTHER, mockShare.mock.calls[1]?.[0]]);
  });

  it('removes a copy left by an app that was closed with the share sheet open', async () => {
    mockFiles.push(LEFT);
    await renderWithI18n(<ExportRoute />);
    await waitFor(() => expect(mockFiles).toEqual([OTHER]));
  });

  it('a refused request says why, in the words of a daily limit', async () => {
    mockReads = [readOf(null), readOf(null)];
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
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('You can ask for one file per day. Try again tomorrow.'),
    ).toBeOnTheScreen();
  });

  it('after a lost answer reads the export before it lets the member ask again', async () => {
    mockReads = [readOf(null), readOf('preparing'), readOf('ready')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    // The read that follows the lost answer says it is preparing; the page then reads it again until it is ready.
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledTimes(3);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('two presses of Request send one request', async () => {
    mockReads = [readOf(null), readOf('ready')];
    let finish: (value: unknown) => void = () => undefined;
    mockInvoke.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderWithI18n(<ExportRoute />);
    const request = await screen.findByRole('button', { name: 'Request my data' });
    await fireEvent.press(request);
    await fireEvent.press(request);
    finish(ready());
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('a read that fails shows the error, and Try again reads again', async () => {
    mockReads = [{ data: null, error: { message: 'network' }, status: 0 }, readOf(null)];
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Request my data' })).toBeOnTheScreen();
  });

  it('Get help opens M67', async () => {
    mockReads = [{ data: null, error: { message: 'network' }, status: 0 }];
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenCalledWith('/help');
  });

  it('keeps the page preparing until the read that follows a lost answer has settled', async () => {
    mockReads = [readOf(null), readOf('preparing')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    const request = await screen.findByRole('button', { name: 'Request my data' });
    let open!: () => void;
    mockGate = new Promise<void>((resolve) => (open = resolve));
    await fireEvent.press(request);
    // The request is over and its answer lost; the read is slow: no second request can be sent meanwhile.
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    await fireEvent.press(request);
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    mockGate = null;
    open();
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('says so when the request failed and the read shows no new export', async () => {
    mockReads = [readOf(null), readOf(null)];
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response(JSON.stringify({ code: 'internal' }), { status: 500 }),
    });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('Something went wrong. Try again, or contact help with code M60.'),
    ).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: 'Request my data' })).toBeEnabled();
  });

  it('keeps a failed request written on the page, as a line of its own, until the member asks again', async () => {
    mockReads = [readOf(null), readOf(null)];
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response(JSON.stringify({ code: 'internal' }), { status: 500 }),
    });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Try again, or contact help with code M60.',
    );
    // The line is the page's own, not a snackbar's: it stays while nothing else happens.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    mockReads = [readOf('preparing')];
    mockInvoke.mockResolvedValue({ data: {}, error: null, response: new Response('{}') });
    await fireEvent.press(screen.getByRole('button', { name: 'Request my data' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('drops a lost-answer line once a later read shows the export was made, but not a refusal', async () => {
    const down = { data: null, error: { message: 'network' }, status: 0 };
    mockReads = [readOf(null), down, readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    let onChange: (state: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementationOnce((_type, handler) => {
      onChange = handler;
      return { remove: jest.fn() };
    });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No connection/u);
    // Back on the network, the app returns to the front: the export is there, and the old words go.
    await act(() => {
      onChange('active');
    });
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says nothing of a lost answer when the read shows the export was made', async () => {
    mockReads = [readOf(null), readOf('preparing')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(screen.queryByText(/No connection/u)).toBeNull();
  });

  it('keeps reading a preparing export after one read failed', async () => {
    mockReads = [
      readOf('preparing'),
      { data: null, error: { message: 'network' }, status: 0 },
      readOf('ready'),
    ];
    await renderWithI18n(<ExportRoute />);
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledTimes(3);
  });

  it('keeps a ready export on the page when the read after a failed save fails too', async () => {
    mockReads = [readOf('ready'), { data: null, error: { message: 'network' }, status: 0 }];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save or share' })).toBeOnTheScreen();
  });

  it('shares nothing once the member has left the page during the download', async () => {
    mockReads = [readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    let done!: () => void;
    mockDownload.mockImplementation(
      () =>
        new Promise((resolve) => {
          done = () => {
            mockFiles.push(LEFT);
            resolve({ uri: LEFT });
          };
        }),
    );
    const view = await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    await waitFor(() => expect(mockDownload).toHaveBeenCalled());
    await view.unmount();
    // The download itself was given the signal that leaving aborts.
    const options = mockDownload.mock.calls[0]?.[2] as { signal: AbortSignal };
    expect(options.signal.aborted).toBe(true);
    done();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mockShare).not.toHaveBeenCalled();
    expect(mockFiles).toEqual([OTHER]);
  });

  it('never downloads once the member has left the page', async () => {
    mockReads = [readOf('ready')];
    let answer!: (value: unknown) => void;
    mockInvoke.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save or share' }));
    await view.unmount();
    answer(ready());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mockDownload).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('reads the export again when the app comes back to the front', async () => {
    mockReads = [readOf('ready'), readOf('expired')];
    let onChange: (state: AppStateStatus) => void = () => undefined;
    const subscription = { remove: jest.fn() };
    jest.spyOn(AppState, 'addEventListener').mockImplementationOnce((_type, handler) => {
      onChange = handler;
      return subscription;
    });
    const view = await renderWithI18n(<ExportRoute />);
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    await act(() => {
      onChange('active');
    });
    expect(
      await screen.findByText('Your last file has expired. You can ask for a new one.'),
    ).toBeOnTheScreen();
    await view.unmount();
    expect(subscription.remove).toHaveBeenCalled();
  });

  it('draws the page again, from a new read, when the file stops being offered', async () => {
    const soon = new Date(Date.now() + 300).toISOString();
    const ending = {
      data: {
        export: { ...exportRow('ready'), expires_at: soon },
        next_allowed_at: null,
      },
      error: null,
      status: 200,
    };
    mockReads = [ending, readOf('expired')];
    await renderWithI18n(<ExportRoute />);
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(
      await screen.findByText('Your last file has expired. You can ask for a new one.'),
    ).toBeOnTheScreen();
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
  });

  it('treats a file whose time has passed as expired', async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    mockReads = [
      {
        data: { export: { ...exportRow('ready'), expires_at: past }, next_allowed_at: null },
        error: null,
        status: 200,
      },
    ];
    await renderWithI18n(<ExportRoute />);
    expect(
      await screen.findByText('Your last file has expired. You can ask for a new one.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save or share' })).toBeNull();
  });

  it('keeps reading when a read is slower than the poll', async () => {
    mockReads = [readOf('preparing'), readOf('preparing'), readOf('preparing'), readOf('ready')];
    mockDelay = 60;
    await renderWithI18n(<ExportRoute />);
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
  });

  it('reads before it asks again when the read that followed a lost answer failed too', async () => {
    mockReads = [
      readOf(null),
      { data: null, error: { message: 'network' }, status: 0 },
      readOf('preparing'),
    ];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('a refusal is said even when another device already made an export', async () => {
    mockReads = [readOf(null), readOf('preparing')];
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response(JSON.stringify({ code: 'rate_limited' }), { status: 429 }),
    });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('You can ask for one file per day. Try again tomorrow.'),
    ).toBeOnTheScreen();
  });

  it('a lost answer is said when the read still shows only the old expired export', async () => {
    mockReads = [readOf('expired'), readOf('expired')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
  });

  it('does not ask again while the read before it keeps failing', async () => {
    const down = { data: null, error: { message: 'network' }, status: 0 };
    mockReads = [readOf(null), down, down, readOf('preparing')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    await screen.findByText('No connection. Check your network and try again.');
    // The press reads first, and that read fails: nothing is asked.
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(3));
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    // The next press reads again, finds the export being built, and asks nothing.
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('after a request that was made but whose read failed, reads before asking again', async () => {
    const down = { data: null, error: { message: 'network' }, status: 0 };
    mockReads = [readOf(null), down, readOf('ready')];
    mockInvoke.mockResolvedValue(ready());
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    await screen.findByText('No connection. Check your network and try again.');
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('asks again when the read before it shows only a made export that has expired', async () => {
    const down = { data: null, error: { message: 'network' }, status: 0 };
    mockReads = [readOf(null), down, readOf('expired')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    await screen.findByText('No connection. Check your network and try again.');
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(2));
  });

  it('says a lost answer when the read shows only a failed export', async () => {
    mockReads = [readOf(null), readOf('failed')];
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
  });

  it('draws the page again at the second boundary when the read at the first one failed', async () => {
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    mockReads = [
      {
        data: {
          export: { ...exportRow('ready'), expires_at: at(700) },
          next_allowed_at: at(100),
        },
        error: null,
        status: 200,
      },
      { data: null, error: { message: 'network' }, status: 0 },
    ];
    await renderWithI18n(<ExportRoute />);
    expect(await screen.findByText('Your file is ready')).toBeOnTheScreen();
    expect(
      await screen.findByText(
        'Your last file has expired. You can ask for a new one.',
        {},
        { timeout: 3000 },
      ),
    ).toBeOnTheScreen();
  });

  it('a server fault on the request and on the read after it says what went wrong', async () => {
    const fault = { data: null, error: { message: 'boom', code: 'XX000' }, status: 500 };
    mockReads = [readOf(null), fault];
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response(JSON.stringify({ code: 'internal' }), { status: 500 }),
    });
    await renderWithI18n(<ExportRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Request my data' }));
    expect(
      await screen.findByText('Something went wrong. Try again, or contact help with code M60.'),
    ).toBeOnTheScreen();
  });
});
