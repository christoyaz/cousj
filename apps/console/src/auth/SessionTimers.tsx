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
import { STAFF_CALL_TIMEOUT_MS, useAuth } from './AuthProvider';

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
  const lastActivity = useRef(0);
  const warned = useRef(false);

  const stay = useCallback(() => {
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

    // The server is asked to end the session, but a server that never answers must not keep the person here.
    async function leave(reason: Reason) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, STAFF_CALL_TIMEOUT_MS);
      });
      await Promise.race([endLocal(), limit]);
      clearTimeout(timer);
      void navigate(`/login?reason=${reason}`, { replace: true });
    }

    function end(reason: Reason) {
      if (leaving) return;
      leaving = true;
      setWarning(false);
      void leave(reason);
    }

    function onActivity() {
      // While the dialog is up only its button counts: a Tab key or a click elsewhere must not hide the countdown.
      if (!warned.current) lastActivity.current = Date.now();
    }

    function tick() {
      const now = Date.now();
      // A start time that cannot be read is treated as past the limit: fail closed.
      if (!(now - began < ABSOLUTE_LIMIT_MS)) return end('expired');
      const idle = now - lastActivity.current;
      if (idle >= IDLE_LIMIT_MS) return end('idle');
      if (idle >= IDLE_WARNING_MS && !warned.current) {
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
      document.removeEventListener('pointerdown', onActivity, true);
      document.removeEventListener('keydown', onActivity, true);
    };
  }, [startedAt, endLocal, navigate, stay]);

  if (startedAt === null) return null;
  return (
    <Dialog
      open={warning}
      onOpenChange={(open) => {
        if (!open) stay();
      }}
    >
      <DialogContent>
        <DialogTitle>{t('console.session.idle.title')}</DialogTitle>
        <DialogDescription>{t('console.session.idle.body')}</DialogDescription>
        <Button onClick={stay}>{t('console.session.idle.stay')}</Button>
      </DialogContent>
    </Dialog>
  );
}
