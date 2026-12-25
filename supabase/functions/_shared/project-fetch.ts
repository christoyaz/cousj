// The one raw fetch an Edge Function may use (design 08 §15.5): calls to the project's own API (SUPABASE_URL, the
// internal gateway, which safeFetch's public-address rules would refuse). Any other origin is refused and a redirect
// is not followed. Every other outbound call goes through safeFetch. The check edge-fetch-safe (tools/ci/edge-fetch.ts) leaves this file out.
export function projectFetch(projectUrl: string | undefined, seam?: typeof fetch): typeof fetch {
  const send = seam ?? fetch;
  return (input, init) => {
    const target = new URL(input instanceof Request ? input.url : input);
    // Only http and https have an origin of their own: every other scheme's is the text 'null'.
    if (!/^https?:$/.test(target.protocol) || target.origin !== new URL(projectUrl ?? '').origin) {
      throw new TypeError('projectFetch calls the project URL only');
    }
    return send(input, { ...init, redirect: 'error' });
  };
}
