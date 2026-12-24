// The console's session timers (design 06 §4.4): a dialog after 13 minutes without pointerdown or keydown and a
// local sign-out at 15 (`reason=idle`), and a sign-out 8 hours after `admin_session_start` (`reason=expired`),
// whatever the activity. One tick a second compares Date.now() with the last activity and the session start, so a
// computer that slept past a limit signs out at its next tick (a timer per limit would not). The idle and absolute
// time-outs keep the local sign-out only; the Sign out button owns the IdP end-session redirect.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '../components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/Dialog';
import { useReturnFocus } from '../components/ui/useReturnFocus';
import { useAuth } from './AuthProvider';

const MINUTE = 60_000;
export const IDLE_WARNING_MS = 13 * MINUTE;
export const IDLE_LIMIT_MS = 15 * MINUTE;
export const ABSOLUTE_LIMIT_MS = 8 * 60 * MINUTE;
const TICK_MS = 1000;

type Reason = 'idle' | 'expired';

export function SessionTimers() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { startedAt, endLocal } = useAuth();
  const [warning, setWarning] = useState(false);
  const returnFocus = useReturnFocus(warning);
  const lastActivity = useRef(0);
  const warned = useRef(false);

  // Set by the effect: ends the session when a limit has passed, and says whether it did.
  const expire = useRef<() => boolean>(() => false);

  const stay = useCallback(() => {
    // A limit that passed while the computer slept is not undone by the key that wakes it.
    if (expire.current()) return;
    lastActivity.current = Date.now();
    warned.current = false;
    setWarning(false);
  }, []);

  useEffect(() => {
    if (startedAt === null) return;
    const began = Date.parse(startedAt);
    let leaving = false;
    lastActivity.current = Date.now();
    warned.current = false;

    function end(reason: Reason) {
      if (leaving) return;
      leaving = true;
      // The tab forgets the session at once (endLocal's first step); the server's answer is not waited for.
      endLocal(reason).catch(() => undefined);
      void navigate(`/login?reason=${reason}`, { replace: true });
    }

    // True when a limit has passed (the session is then ending). A start time that cannot be read counts as past
    // the 8 hours: fail closed.
    expire.current = () => {
      if (leaving) return true;
      const now = Date.now();
      if (!(now - began < ABSOLUTE_LIMIT_MS)) end('expired');
      else if (now - lastActivity.current >= IDLE_LIMIT_MS) end('idle');
      return leaving;
    };

    function onActivity() {
      // While the dialog is up only its button counts: a Tab key or a click elsewhere must not hide the countdown.
      if (warned.current || expire.current()) return;
      lastActivity.current = Date.now();
    }

    function tick() {
      if (expire.current()) return;
      if (Date.now() - lastActivity.current >= IDLE_WARNING_MS && !warned.current) {
        warned.current = true;
        setWarning(true);
      }
    }

    document.addEventListener('pointerdown', onActivity, true);
    document.addEventListener('keydown', onActivity, true);
    const interval = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(interval);
      setWarning(false);
      expire.current = () => false;
      document.removeEventListener('pointerdown', onActivity, true);
      document.removeEventListener('keydown', onActivity, true);
    };
  }, [startedAt, endLocal, navigate]);

  if (startedAt === null) return null;
  return (
    <Dialog
      open={warning}
      onOpenChange={(open) => {
        if (!open) stay();
      }}
    >
      <DialogContent
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
        // The dialog opens by itself, with no button to go back to: focus returns to the field the person was in.
        onCloseAutoFocus={returnFocus}
      >
        <DialogTitle>{t('console.session.idle.title')}</DialogTitle>
        <DialogDescription>{t('console.session.idle.body')}</DialogDescription>
        <Button onClick={stay}>{t('console.session.idle.stay')}</Button>
      </DialogContent>
    </Dialog>
  );
}
