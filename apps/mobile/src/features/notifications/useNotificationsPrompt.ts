// The just-in-time notifications question (05 §10.2 step 2; M07 as moved by S0-78, S0-95, S0-103; B25): the first
// time a member has sent a ride request or published a trip, a sheet explains the phone's own prompt before it is
// shown. It is due only while notifications are off, the phone can still be asked, and this sheet has not asked it
// before (a refusal is M64's); after a "Not now", only once NOT_NOW_DAYS have passed. Not "undetermined" alone:
// expo-notifications on Android 13+ reads a phone never asked as `denied` with `canAskAgain` true (its permission
// module answers DENIED when notifications are not enabled, before UNDETERMINED), so the sheet's own note of having
// asked (ASKED_KEY, set by Turn on) is what tells a fresh phone from one that refused once. "Turn on notifications" calls the registrar's `ask` (the
// channels, the phone's prompt, then the registration); "Not now" never touches the phone and is remembered, as a
// time, on the phone only (AsyncStorage). The decision is made once per mount, when `show` first turns true. A phone
// that cannot say, or a storage that fails, keeps the sheet away rather than asking blindly: the inbox still fills.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PushPort, PushRegistrar } from '../../lib/push';
import { appPushRegistrar, expoPushPort } from '../../lib/push-native';

/** Days a "Not now" keeps the sheet away (05 §10.2 step 2: never more than once per 7 days). */
export const NOT_NOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_NOW_KEY = 'notif_prompt:not_now_at';
const ASKED_KEY = 'notif_prompt:asked';

export interface PromptStore {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
}

const phoneStore: PromptStore = {
  get: (key) => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
};

export interface NotificationsPromptOptions {
  /** The moment to ask has come (a request was sent, a trip was published). */
  show: boolean;
  /** The app's registrar when left out. */
  registrar?: PushRegistrar;
  /** The phone's notification permission, when left out expo-notifications'. */
  port?: Pick<PushPort, 'getPermission'>;
  store?: PromptStore;
  now?: () => Date;
}

export function useNotificationsPrompt({
  show,
  registrar,
  port,
  store = phoneStore,
  now = () => new Date(),
}: NotificationsPromptOptions): {
  visible: boolean;
  busy: boolean;
  turnOn: () => Promise<void>;
  notNow: () => Promise<void>;
} {
  const { t } = useTranslation();
  const translate = useRef(t);
  const latest = useRef({ registrar, port, store, now });
  useEffect(() => {
    translate.current = t;
    latest.current = { registrar, port, store, now };
  });
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const decided = useRef(false);
  const working = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!show || decided.current) return;
    decided.current = true;
    void (async () => {
      try {
        const current = latest.current;
        const permission = await (current.port ?? expoPushPort()).getPermission();
        if (permission.status === 'granted' || !permission.canAskAgain) return;
        if ((await current.store.get(ASKED_KEY)) !== null) return;
        const stamp = Number(await current.store.get(NOT_NOW_KEY));
        const waited = Number.isFinite(stamp) && stamp > 0 ? current.now().getTime() - stamp : null;
        if (waited !== null && waited < NOT_NOW_DAYS * DAY_MS) return;
        if (mounted.current) setVisible(true);
      } catch {
        // The phone or its storage cannot say: no sheet.
      }
    })();
  }, [show]);

  const turnOn = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      // Noted before the phone is asked: a refusal on Android reads like a fresh phone, so this is the only memory.
      await latest.current.store.set(ASKED_KEY, '1').catch(() => undefined);
      const current = latest.current.registrar ?? appPushRegistrar();
      await current.ask((key) => translate.current(key));
    } catch {
      // Asking failed: the inbox works without push.
    } finally {
      working.current = false;
      if (mounted.current) {
        setBusy(false);
        setVisible(false);
      }
    }
  }, []);

  const notNow = useCallback(async () => {
    if (working.current) return;
    setVisible(false);
    try {
      await latest.current.store.set(NOT_NOW_KEY, String(latest.current.now().getTime()));
    } catch {
      // The note is lost: the sheet may come again sooner. Nothing else depends on it.
    }
  }, []);

  return { visible, busy, turnOn, notNow };
}
