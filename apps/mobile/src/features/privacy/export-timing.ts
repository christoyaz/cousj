// M60's two waits (05 M60; 03 §4.10), in their own module so a test can shorten them.

/** How often the page reads the export again while it is being prepared. */
export const EXPORT_POLL_MS = 8_000;

/** The function waits for the build (15 minutes at most); the app waits a minute, then reads the export. */
export const EXPORT_REQUEST_TIMEOUT_MS = 60_000;
