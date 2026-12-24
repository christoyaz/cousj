// push-receipts' work (design 03 §3.20 steps 4-5, 01 §10.1; B13b): read the tickets svc.push_receipts_due
// gives (rows sent 15 to 65 minutes ago, with their tokens), ask the PushProvider for their receipts in
// requests of at most 1,000 ids, and delete each token whose receipt says DeviceNotRegistered through
// svc.prune_push_token, once. Reading a receipt changes nothing, so a ticket read by two runs in the
// overlapping window is harmless (B13a round 1). A provider failure throws: the next run reads again, and the
// tokens the chunks before it found dead are already pruned (B13b round 1).
import {
  DEAD_TOKEN,
  MAX_RECEIPTS,
  errorCode,
  type PushProvider,
} from '../../../packages/push/src/index.ts';
import type { Svc } from '../_shared/svc.ts';

export interface ReceiptsSummary {
  checked: number;
  errors: number;
  pruned: number;
}

export async function checkReceipts(svc: Svc, provider: PushProvider): Promise<ReceiptsSummary> {
  const due = await svc.receiptsDue();
  const tokenOf = new Map(due.map((entry) => [entry.ticket_id, entry.token]));
  const ids = [...tokenOf.keys()];
  const summary: ReceiptsSummary = { checked: 0, errors: 0, pruned: 0 };
  const pruned = new Set<string>();
  for (let start = 0; start < ids.length; start += MAX_RECEIPTS) {
    const receipts = await provider.receipts(ids.slice(start, start + MAX_RECEIPTS));
    const dead = new Set<string>();
    for (const [id, receipt] of Object.entries(receipts)) {
      summary.checked += 1;
      if (receipt.status !== 'error') continue;
      summary.errors += 1;
      const token = tokenOf.get(id);
      if (errorCode(receipt) === DEAD_TOKEN && token !== undefined) dead.add(token);
    }
    // Each chunk's dead tokens before the next request (B13b round 1), so a later failure keeps them pruned.
    for (const token of dead) {
      if (pruned.has(token)) continue;
      pruned.add(token);
      if (await svc.prune(token)) summary.pruned += 1;
    }
  }
  return summary;
}
