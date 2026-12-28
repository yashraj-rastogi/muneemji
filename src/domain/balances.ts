import type { Entry } from './trade';

export function balanceChange(e: Entry, supplier: boolean) {
  if (supplier) {
    if (e.kind === 'delivery') return e.total;
    if (e.kind === 'payment' || e.kind === 'purchaseReturn') return -e.total;
    return 0;
  }
  if (e.kind === 'collection') return -e.total;
  if (e.mode !== 'Credit') return 0;
  if (e.kind === 'bill') return e.total;
  if (e.kind === 'refund') return -e.total;
  return 0;
}

export class BalanceError extends Error {}

// Snapshots are in key order. At equal timestamps there is no reliable
// sequence, so reconcile all entries for that instant as a group.
export function checkBalances(entries: Entry[]) {
  const rows = [...entries].sort((a, b) => a.at - b.at);
  for (const supplier of [false, true]) {
    const balances = new Map<string, bigint>();
    const changed = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const delta = balanceChange(row, supplier);
      if (delta) {
        if (!row.party.trim() || row.party !== row.party.trim())
          throw new BalanceError('Invalid account name');
        balances.set(row.party, (balances.get(row.party) ?? 0n) + BigInt(delta));
        changed.add(row.party);
      }
      if (rows[index + 1]?.at === row.at) continue;
      for (const party of changed) {
        const balance = balances.get(party)!;
        if (balance < 0n || balance > BigInt(Number.MAX_SAFE_INTEGER))
          throw new BalanceError('Invalid outstanding balance');
      }
      changed.clear();
    }
  }
}
