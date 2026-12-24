// A refused step, inside its dialog (design 06 §8.2), with the way on when the refusal is about the sign-in. An owed
// second factor (mfa_required) is answered here, so the dialog and its text stay; only an existing authenticator is
// asked: with none, the code is not asked and a new sign-in is offered (the factor
// beginMfa() then starts is never shown or verified, and /mfa removes it). A sign-in that is itself too old (reauth_required, 08 §5.9) needs a new sign-in, which
// leaves the page: the typed text is not stored anywhere, so the page says to copy it first. The staff session is
// not started again here: that would drop it, and the page with it, while it asks the server.
import { useContext, useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../auth/AuthProvider';
import { holdSignIn } from '../auth/sign-in-hold';
import { ErrorMessage } from './ErrorMessage';
import { Button } from './ui/Button';
import { Input } from './ui/Field';

type Step = 'ask' | 'busy' | 'rejected' | 'failed' | 'done' | 'signIn';

const CODE = /^\d{6}$/;

/** A refusal about the sign-in itself: the step was not carried out. */
export const isSignInRefusal = (code: string) =>
  code === 'mfa_required' || code === 'reauth_required';

export function DialogRefusal({ code, reference }: { code: string; reference: string }) {
  const { t } = useTranslation();
  // Absent only outside the signed-in console: then the sentence alone.
  const auth = useContext(AuthContext);
  const [step, setStep] = useState<Step>('ask');
  const [typed, setTyped] = useState('');
  const field = useId();
  // For as long as this refusal is on screen, a refused re-read does not take the page away.
  const holds = auth !== null && isSignInRefusal(code);
  useEffect(() => (holds ? holdSignIn() : undefined), [holds]);
  // After a code that did not pass, the box takes the focus again (06 §8.3).
  useEffect(() => {
    if (step === 'rejected' || step === 'failed') document.getElementById(field)?.focus();
  }, [step, field]);

  const message = <ErrorMessage code={code} reference={reference} />;
  if (auth === null || !isSignInRefusal(code)) return message;

  if (step === 'done') return <p role="status">{t('console.stepup.done')}</p>;

  if (code === 'reauth_required' || step === 'signIn') {
    return (
      <div className="grid justify-items-start gap-2">
        {message}
        <p>{t('console.stepup.copy')}</p>
        <Button variant="outline" onClick={() => void auth.endLocal()}>
          {t('console.stepup.signIn')}
        </Button>
      </div>
    );
  }

  const answer = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 'busy' || !CODE.test(typed)) return;
    setStep('busy');
    const begun = await auth.beginMfa();
    if (begun.kind !== 'challenge') {
      setStep(begun.kind === 'enroll' ? 'signIn' : 'failed');
      return;
    }
    const result = await auth.verifyMfa(begun.factorId, typed);
    setTyped('');
    setStep(result === 'verified' ? 'done' : result);
  };

  return (
    <div className="grid gap-2">
      {message}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void answer(event)}>
        <label htmlFor={field} className="grid gap-1 text-sm font-medium">
          {t('console.stepup.code')}
          <Input
            id={field}
            value={typed}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <Button type="submit" variant="outline" disabled={step === 'busy' || !CODE.test(typed)}>
          {t('console.stepup.verify')}
        </Button>
      </form>
      {step === 'rejected' ? <p role="alert">{t('console.mfa.rejected')}</p> : null}
      {step === 'failed' ? <p role="alert">{t('console.mfa.failed')}</p> : null}
    </div>
  );
}
