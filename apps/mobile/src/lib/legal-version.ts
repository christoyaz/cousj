/** "1" from "charter@v1": the number the member reads. */
export function shortVersion(version: string): string {
  const at = version.lastIndexOf('@v');
  return at === -1 ? version : version.slice(at + 2);
}
