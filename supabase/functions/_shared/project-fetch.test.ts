import { projectFetch } from './project-fetch.ts';

const answer = (seen: string[], inits: (RequestInit | undefined)[]) =>
  ((input: string | URL | Request, init?: RequestInit) => {
    seen.push(String(input instanceof Request ? input.url : input));
    inits.push(init);
    return Promise.resolve(new Response('ok'));
  }) as typeof fetch;

Deno.test('projectFetch calls the project URL and never follows a redirect', async () => {
  const seen: string[] = [];
  const inits: (RequestInit | undefined)[] = [];
  const send = projectFetch('http://kong:8000/', answer(seen, inits));
  await send('http://kong:8000/rest/v1/rpc/x', { method: 'POST' });
  if (seen.join() !== 'http://kong:8000/rest/v1/rpc/x') throw new Error(seen.join());
  if (inits[0]?.redirect !== 'error' || inits[0]?.method !== 'POST') throw new Error('init');
});

Deno.test('projectFetch refuses every other origin, and a missing project URL', () => {
  const seen: string[] = [];
  const cases: [string | undefined, string][] = [
    ['http://kong:8000', 'https://example.test/x'],
    ['http://kong:8000', 'http://kong:8000.example.test/x'],
    ['http://kong:8000', 'http://kong:8001/x'],
    [undefined, 'http://kong:8000/x'],
  ];
  for (const [base, target] of cases) {
    let refused = false;
    try {
      projectFetch(base, answer(seen, []))(target);
    } catch {
      refused = true;
    }
    if (!refused) throw new Error(`sent to ${target}`);
  }
  if (seen.length !== 0) throw new Error(seen.join());
});
