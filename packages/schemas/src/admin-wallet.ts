// B87 (06 §9.15, 03 §3.19): the answer of admin_set_wallet_enabled.
import { z } from 'zod';

const walletSwitched = z.object({
  enabled: z.boolean(),
  holds_returned: z.number().int().nonnegative(),
});

export interface WalletSwitched {
  enabled: boolean;
  holdsReturned: number;
}

export function parseWalletSwitched(answer: unknown): WalletSwitched | null {
  const parsed = walletSwitched.safeParse(answer);
  return parsed.success
    ? { enabled: parsed.data.enabled, holdsReturned: parsed.data.holds_returned }
    : null;
}
