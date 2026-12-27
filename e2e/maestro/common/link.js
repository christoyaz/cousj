// Asks the runner's link-cut server (tools/ci/link-cut.ts) to cut or restore the server. STEP is 'cut' or 'restore'.
/* global http, LINK_URL, STEP */
const answer = http.get(LINK_URL + '/' + STEP);
if (answer.status !== 200) throw new Error('link ' + STEP + ' failed: ' + answer.status);
