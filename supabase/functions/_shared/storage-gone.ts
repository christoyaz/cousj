// Storage answers a file that is not there with HTTP 400 and statusCode "404" in the body (seen on the local
// stack, 22 Dec 2026), not with an HTTP 404.
export async function gone(response: Response): Promise<boolean> {
  try {
    const body = (await response.json()) as { statusCode?: unknown };
    return String(body.statusCode) === '404';
  } catch {
    return false;
  }
}
