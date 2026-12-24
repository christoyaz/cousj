// An answer that never came, or could not be read: the server may have stored what was sent. A coded refusal is
// not one of these.
const UNANSWERED = ['network', 'timeout', 'edge_blocked', 'unknown'];

export const unanswered = (code: string) => UNANSWERED.includes(code);
