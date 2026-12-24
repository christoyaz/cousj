// The planted and clean cases of edge-fetch-safe.yaml (design 08 §15.5), run by `semgrep --test` in
// tools/ci/semgrep.ts. The scan leaves this folder out, and it is never compiled or linted.
declare const safeFetch: any;
declare const deps: any;
declare const url: string;

// ok: edge-fetch-safe
interface Seam {
  fetch?: typeof fetch;
}
// ok: edge-fetch-safe
interface GlobalSeam {
  fetch?: typeof globalThis.fetch;
}

async function raw() {
  // ruleid: edge-fetch-safe
  await fetch(url);
  // ruleid: edge-fetch-safe
  await fetch(url, { method: 'POST' });
  // ruleid: edge-fetch-safe
  await globalThis.fetch(url);
  // ruleid: edge-fetch-safe
  await globalThis['fetch'](url);
  // ruleid: edge-fetch-safe
  await self.fetch(url);
  // ruleid: edge-fetch-safe
  await window.fetch(url);
}

function aliased() {
  // ruleid: edge-fetch-safe
  const send = fetch;
  // ruleid: edge-fetch-safe
  const later = globalThis.fetch;
  // ruleid: edge-fetch-safe
  const { fetch: taken } = globalThis;
  return [send, later, taken];
}

// Second review: fetch taken as a value is a raw fetch too.
function passedOn(options: Seam) {
  // ruleid: edge-fetch-safe
  const fetcher = options.fetch ?? fetch;
  // ruleid: edge-fetch-safe
  const either = options.fetch || globalThis.fetch;
  // ruleid: edge-fetch-safe
  let later = fetch;
  // ruleid: edge-fetch-safe
  const held = { fetch };
  return [fetcher, either, later, held];
}

// ruleid: edge-fetch-safe
function defaulted(send = fetch) {
  return send(url);
}

// ruleid: edge-fetch-safe
function defaultedGlobal(send = globalThis.fetch) {
  return send(url);
}

// Targeted check: globalThis.fetch, self.fetch and window.fetch are the same function in any position.
function handedOn(o: Seam, c: boolean) {
  // ruleid: edge-fetch-safe
  const held = { fetch: globalThis.fetch, ...o };
  // ruleid: edge-fetch-safe
  const picked = c ? o.fetch : globalThis.fetch;
  // ruleid: edge-fetch-safe
  const bound = globalThis.fetch.bind(globalThis);
  // ruleid: edge-fetch-safe
  const arrow = (send = globalThis.fetch) => send(url);
  // ruleid: edge-fetch-safe
  const own = o.fetch ?? self.fetch;
  // ruleid: edge-fetch-safe
  deps.use(window.fetch, url);
  // ruleid: edge-fetch-safe
  return [held, picked, bound, arrow, own, globalThis['fetch']];
}

// ruleid: edge-fetch-safe
function destructured({ fetch: send = fetch }) {
  return send(url);
}

// Targeted check: a destructured default, typed or not, in any binding.
// ruleid: edge-fetch-safe
function typed({ fetch: send = fetch }: Seam) {
  return send(url);
}
// ruleid: edge-fetch-safe
const arrowed = ({ url: to, fetch: send = globalThis.fetch }: any) => send(to);

function bound(o: Seam) {
  // ruleid: edge-fetch-safe
  const { fetch: send = fetch } = o;
  // ruleid: edge-fetch-safe
  self['fetch'](url);
  return send;
}

async function safe(options: Seam) {
  // ok: edge-fetch-safe
  await safeFetch(url, { fetch: options.fetch });
  // ok: edge-fetch-safe
  await deps.fetch(url);
}

export default {
  // ok: edge-fetch-safe
  fetch(request: Request) {
    return new Response(request.url);
  },
};
