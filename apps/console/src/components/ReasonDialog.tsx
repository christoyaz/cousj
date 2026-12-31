// ReasonDialog (design 06 §8.2, §5.4, §5.5, R-3): the consequence summary, the reason (10 to 500 characters
// after trim, with a counter), an optional message to the member (at most 300), quick-pick templates that
// fill the reason and stay editable, and an optional typed confirmation (bans, the kill switch, role grants).
// A client_request_id is made each time the dialog opens and kept for every retry while it stays open, so a
// repeated click replays the same request (03 §1.4). The server checks every rule again (R-3, R-15).
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CHOICE, RADIO } from '../pages/look';
import { Button } from './ui/Button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/Dialog';
import { Input, Textarea } from './ui/Field';
import { useReturnFocus } from './ui/useReturnFocus';

export const REASON_MIN = 10;
export const REASON_MAX = 500;
export const USER_MESSAGE_MAX = 300;

export interface ReasonResult {
  reason: string;
  userMessage: string | null;
  /** The picked category, when the dialog asks for one. */
  category?: string;
  clientRequestId: string;
}

export interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  confirmLabel: string;
  onConfirm: (result: ReasonResult) => void;
  /** What the action will do, from a preview RPC when one exists. */
  consequence?: ReactNode;
  /** Ready-made reasons (already translated) that fill the reason box. */
  templates?: readonly string[];
  allowUserMessage?: boolean;
  /** The message box's label, when more than the one member reads it. */
  userMessageLabel?: string;
  /** A word the staff member types before Confirm (a ban, the kill switch, a role grant). */
  confirmWord?: string;
  /** True for a harsh action (a ban, a suspension, a removal, a closing, a cancellation): Confirm is red. */
  destructive?: boolean;
  /** A category the member is shown: one must be picked, and none is picked beforehand. */
  category?: { legend: string; options: readonly { value: string; label: string }[] };
  /** True while the mutation runs: Confirm is disabled (06 §5.5). */
  pending?: boolean;
  /** True while Confirm must wait for something else, such as the consequences; Cancel still works. */
  blocked?: boolean;
}

export function ReasonDialog({ open, onOpenChange, ...props }: ReasonDialogProps) {
  // While the mutation runs the dialog stays open (Esc, the overlay and Cancel do nothing), so a reopening
  // cannot make a second request id for the same decision (06 §5.5; review round 1). The id is kept for the
  // dialog's life, as §5.5 asks: a retry after an error replays the same request, even with an edited reason.
  // Focus goes back to the opener on close (06 §8.3; review round 2): captured here, since the form mounts late.
  const returnFocus = useReturnFocus(open);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || props.pending !== true) onOpenChange(next);
      }}
    >
      {/* Mounted only while open, so each opening starts empty with a new request id. */}
      {open ? <ReasonForm {...props} onCloseAutoFocus={returnFocus} /> : null}
    </Dialog>
  );
}

function ReasonForm({
  title,
  confirmLabel,
  onConfirm,
  consequence,
  templates = [],
  allowUserMessage = false,
  userMessageLabel,
  confirmWord,
  category,
  pending = false,
  blocked = false,
  destructive = false,
  onCloseAutoFocus,
}: Omit<ReasonDialogProps, 'open' | 'onOpenChange'> & {
  onCloseAutoFocus: (event: Event) => void;
}) {
  const { t } = useTranslation();
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [userMessage, setUserMessage] = useState('');
  const [typed, setTyped] = useState('');
  // A word asked for again (a box unticked and ticked) is typed again.
  const [typedFor, setTypedFor] = useState(confirmWord);
  if (typedFor !== confirmWord) {
    setTypedFor(confirmWord);
    setTyped('');
  }
  const [picked, setPicked] = useState<string | null>(null);
  const categoryName = useId();
  const reasonCount = useId();
  const messageCount = useId();
  const reasonRule = useId();

  const trimmed = reason.trim();
  const message = userMessage.trim();
  const reasonOk = trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX;
  const messageOk = message.length <= USER_MESSAGE_MAX;
  const wordOk = confirmWord === undefined || typed === confirmWord;
  const categoryOk = category === undefined || picked !== null;
  const canConfirm = reasonOk && messageOk && wordOk && categoryOk && !pending && !blocked;

  return (
    <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
      <DialogTitle>{title}</DialogTitle>
      {consequence === undefined ? (
        <DialogDescription className="sr-only">{t('console.reason.description')}</DialogDescription>
      ) : (
        <DialogDescription asChild>
          <div>{consequence}</div>
        </DialogDescription>
      )}
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (canConfirm) {
            onConfirm({
              reason: trimmed,
              userMessage: message === '' ? null : message,
              ...(category === undefined || picked === null ? {} : { category: picked }),
              clientRequestId,
            });
          }
        }}
      >
        {templates.length > 0 ? (
          <div
            role="group"
            aria-label={t('console.reason.templates')}
            className="flex flex-wrap gap-2"
          >
            {templates.map((template) => (
              <Button key={template} variant="outline" onClick={() => setReason(template)}>
                {template}
              </Button>
            ))}
          </div>
        ) : null}
        <div className="grid gap-1">
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reason.label')}
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              autoComplete="off"
              spellCheck
              aria-describedby={`${reasonRule} ${reasonCount}`}
              aria-invalid={reason !== '' && !reasonOk}
            />
          </label>
          <span id={reasonRule} className="text-xs text-muted-foreground">
            {t('console.reason.noPersonalData')}
          </span>
          <span id={reasonCount} className="text-xs text-muted-foreground">
            {t('console.reason.counter', { count: trimmed.length, max: REASON_MAX })}
          </span>
        </div>
        {category === undefined ? null : (
          <fieldset className="grid gap-1 text-sm">
            <legend className="font-medium">{category.legend}</legend>
            {category.options.map((option) => (
              <label key={option.value} className={CHOICE}>
                <input
                  type="radio"
                  className={RADIO}
                  name={categoryName}
                  value={option.value}
                  checked={picked === option.value}
                  onChange={() => setPicked(option.value)}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        )}
        {allowUserMessage ? (
          <div className="grid gap-1">
            <label className="grid gap-1 text-sm font-medium">
              {userMessageLabel ?? t('console.reason.userMessage')}
              <Textarea
                value={userMessage}
                onChange={(event) => setUserMessage(event.target.value)}
                autoComplete="off"
                spellCheck
                aria-describedby={messageCount}
                aria-invalid={!messageOk}
              />
            </label>
            <span id={messageCount} className="text-xs text-muted-foreground">
              {t('console.reason.counter', { count: message.length, max: USER_MESSAGE_MAX })}
            </span>
          </div>
        ) : null}
        {confirmWord === undefined ? null : (
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reason.typeToConfirm', { word: confirmWord })}
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              {t('console.reason.cancel')}
            </Button>
          </DialogClose>
          <Button
            type="submit"
            variant={destructive ? 'destructive' : 'default'}
            disabled={!canConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
