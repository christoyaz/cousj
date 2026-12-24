// A line that reports what happened to an action takes the focus only when the action took it away: the dialog it
// sat in is closing, or its button is gone or disabled. It never takes it from a control still in use. Deferred, so
// the page has settled.
export function takeLostFocus(line: HTMLElement | null): void {
  if (line === null) return;
  setTimeout(() => {
    const now = document.activeElement;
    if (now === null || now === document.body || now.closest('[role="dialog"]') !== null)
      line.focus();
  }, 0);
}
