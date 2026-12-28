// What the two reports pages share: the colour family of each report state (06 §8.2; the label is always text too),
// and the words of a quick message.
import type { ReportStatus } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { CircleArrowUp, CircleCheck, CircleDot, CircleX, Eye, type LucideIcon } from 'lucide-react';
import type { StatusTone } from '../../components/StatusBadge';

export const REPORT_STATUS_TONE: Record<ReportStatus, StatusTone> = {
  open: 'warning',
  in_review: 'info',
  escalated: 'error',
  actioned: 'success',
  dismissed: 'neutral',
};

export const REPORT_STATUS_ICON: Record<ReportStatus, LucideIcon> = {
  open: CircleDot,
  in_review: Eye,
  escalated: CircleArrowUp,
  actioned: CircleCheck,
  dismissed: CircleX,
};

// A quick reply is stored as its code (02 messages.quick_reply_code); staff read its words. The sender's side of the
// ride is not sent, so a driver's at_pickup reads with the passenger's words (the app says "pickup point").
const QUICK_WORDS: Record<string, string> = {
  at_pickup: tk('chat.quickReply.at_pickup'),
  running_5_late: tk('chat.quickReply.running_5_late'),
  running_10_late: tk('chat.quickReply.running_10_late'),
  on_my_way: tk('chat.quickReply.on_my_way'),
  boarded: tk('chat.quickReply.boarded'),
  cant_find_you: tk('chat.quickReply.cant_find_you'),
};

/** A message as staff read it: a quick reply's words, else the text itself. */
export function words(t: (key: string) => string, code: string | null, body: string): string {
  const key = code !== null && Object.hasOwn(QUICK_WORDS, code) ? QUICK_WORDS[code] : undefined;
  return key === undefined ? body : t(key);
}
