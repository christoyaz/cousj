// Cuts the API gateway's and PostgREST's logs down to their request lines for the Android run's artifact: time,
// method, path and status. Queries (where keys and signed tokens travel), headers, addresses, bodies and every
// other line are dropped (android-e2e.yml). Usage: docker logs <container> 2>&1 | node tools/ci/gateway-log.ts

// `address - role [time] "METHOD path?query HTTP/x" status …`
const REQUEST = /^\S+ - \S+ \[([^\]]+)\] "([A-Z]+) ([^ ?#"]+)[^"]*" (\d{3})\b/;
/** A path segment that reads as a signed token. */
const TOKEN = /eyJ[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*/g;

export function gatewayLines(text: string): string {
  return text
    .split('\n')
    .flatMap((line) => {
      const [, time, method, path, status] = REQUEST.exec(line) ?? [];
      return status === undefined
        ? []
        : [`${String(time)} ${String(method)} ${String(path).replace(TOKEN, '…')} ${status}\n`];
    })
    .join('');
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  process.stdout.write(gatewayLines(Buffer.concat(chunks).toString('utf8')));
}
