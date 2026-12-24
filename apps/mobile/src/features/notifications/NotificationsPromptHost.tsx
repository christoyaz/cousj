// The notifications sheet (05 M07 as moved by S0-78; §10.2 step 2; B25): S0-67's ConfirmSheet over M26 after the first
// request is sent ("Get told when <driver> answers") and over M21 at the first publish ("Get told when someone asks for
// a seat"), with "Turn on notifications" (the phone's own prompt follows) and "Not now" (never the prompt). When it is
// due, and what each button does, is useNotificationsPrompt's.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmSheet } from '../../ui';
import { useNotificationsPrompt, type NotificationsPromptOptions } from './useNotificationsPrompt';

export type NotificationsPromptHostProps = Omit<NotificationsPromptOptions, 'show'> & {
  /** The moment to ask has come. */
  show: boolean;
  /** Told as the sheet opens and closes, so the page can be hidden from the screen reader behind it. */
  onVisibleChange?: (open: boolean) => void;
} & ({ context: 'request'; name: string } | { context: 'publish'; name?: undefined });

export function NotificationsPromptHost(props: NotificationsPromptHostProps) {
  const { t } = useTranslation();
  const prompt = useNotificationsPrompt(props);
  const request = props.context === 'request';
  const { onVisibleChange } = props;
  useEffect(() => {
    onVisibleChange?.(prompt.visible);
  }, [prompt.visible, onVisibleChange]);
  return (
    <ConfirmSheet
      visible={prompt.visible}
      title={
        request
          ? t('notifPrompt.request.title', { name: props.name })
          : t('notifPrompt.publish.title')
      }
      body={request ? t('notifPrompt.request.body') : t('notifPrompt.publish.body')}
      confirm={{
        label: t('notifPrompt.turnOn'),
        onPress: () => void prompt.turnOn(),
        busy: prompt.busy,
      }}
      cancelLabel={t('notifPrompt.notNow')}
      onCancel={() => void prompt.notNow()}
      testID="notifications-prompt"
    />
  );
}
