// The console's wallet kill switch (06 §9.15, 03 §3.19): admin_set_wallet_enabled, admin with MFA and a recent
// sign-in, a reason and the typed words; the server checks all of it again. The caller owns the time limit.
import { parseWalletSwitched, type WalletSwitched } from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export type SetWalletClient = {
  rpc(
    name: 'admin_set_wallet_enabled',
    args: { p_enabled: boolean; p_reason: string; p_confirm_text: string },
  ): { abortSignal(signal: AbortSignal): Pending };
};

export async function adminSetWalletEnabled(
  client: SetWalletClient,
  input: { enabled: boolean; reason: string; confirmText: string },
  signal: AbortSignal,
): Promise<RpcResult<WalletSwitched>> {
  const answer = await client
    .rpc('admin_set_wallet_enabled', {
      p_enabled: input.enabled,
      p_reason: input.reason,
      p_confirm_text: input.confirmText,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseWalletSwitched);
}
