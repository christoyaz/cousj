// While a dialog shows a refusal about the sign-in (components/DialogRefusal), the console stays where it is. The
// re-reads that follow any write, a tab change or a poll are refused the same way; acting on them would leave the
// dialog for /mfa or /login and lose what was typed. The server still refuses every call: this holds the screen only.
let holds = 0;

export const signInHeld = () => holds > 0;

export function holdSignIn(): () => void {
  holds += 1;
  return () => {
    holds -= 1;
  };
}
