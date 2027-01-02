// C15 Wallet (design 06 §9.15): for now the off switch of paid rides only (03 §3.19). The state is read from the
// settings list; the button stays even when that read fails, since switching off is never refused for being off.
// The server checks who may, the recent sign-in, the reason and the typed words.
import { adminListSettings, adminSetWalletEnabled } from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';

/** The words the staff member types before Confirm (06 §9.15). */
const OFF_WORDS = 'PAID RIDES OFF';
const CALL_LIMIT_MS = 15_000;
const STATE_KEY = ['settings', 'member', 'wallet.enabled'];

const codeOf = (error: unknown) => (error instanceof ReadFailure ? error.code : 'unknown');

export function WalletPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);

  const state = useQuery({
    queryKey: STATE_KEY,
    queryFn: async ({ signal }) => {
      const rows = unwrap(await adminListSettings(client, 'member', signal));
      const value = rows.find((row) => row.key === 'wallet.enabled')?.value;
      if (typeof value !== 'boolean') throw new ReadFailure('unknown');
      return value;
    },
  });
  const off = useMutation({
    onMutate: (result: ReasonResult) => setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async (result: ReasonResult) =>
      unwrap(
        await adminSetWalletEnabled(
          client,
          { enabled: false, reason: result.reason, confirmText: OFF_WORDS },
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      ),
    onSuccess: async (data) => {
      setOpen(false);
      // The server's own answer is the state now; a read still on its way would be older than it.
      await queryClient.cancelQueries({ queryKey: STATE_KEY });
      queryClient.setQueryData(STATE_KEY, data.enabled);
    },
    // Not waited for: the answer to the press is shown whether or not the state can be read again.
    onSettled: () => {
      inFlight.current = false;
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });
  const confirm = (result: ReasonResult) => {
    if (inFlight.current) return;
    inFlight.current = true;
    off.mutate(result);
  };

  return (
    <section className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.wallet.title')}</h1>
      <p className="rounded-md border border-input bg-card p-3 font-medium">
        {t('console.wallet.testMode')}
      </p>
      <h2 className="text-lg font-medium">{t('console.wallet.state.label')}</h2>
      {/* A state that could not be read again is not shown as current. */}
      {state.data === undefined || state.isError || state.isPaused ? null : (
        <p>{state.data ? t('console.wallet.state.on') : t('console.wallet.state.off')}</p>
      )}
      {state.isError ? <ErrorMessage code={codeOf(state.error)} reference={reference} /> : null}
      {/* Not once the state says they are on again. */}
      {off.data === undefined || (state.data === true && !state.isError) ? null : (
        <p role="status">{t('console.wallet.off.done', { count: off.data.holdsReturned })}</p>
      )}
      <div>
        <Button
          variant="outline"
          onClick={() => {
            off.reset();
            setOpen(true);
          }}
        >
          {t('console.wallet.off.button')}
        </Button>
      </div>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={t('console.wallet.off.title')}
        confirmLabel={t('console.wallet.off.confirm')}
        confirmWord={OFF_WORDS}
        destructive
        pending={off.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.wallet.off.summary')}</p>
            {off.error === null ? null : (
              <DialogRefusal code={codeOf(off.error)} reference={reference} />
            )}
          </div>
        }
        onConfirm={confirm}
      />
    </section>
  );
}
