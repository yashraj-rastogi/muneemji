import { checkBalances } from '../domain/balances';
import type { Backup } from './backup';
import { subtotal, type Entry, type Line } from '../domain/trade';

// Backup arrays are in database key order, not necessarily transaction order.
export function checkBook(data: Backup) {
  checkBalances(data.book);
  const documents = new Map(data.book.map((e) => [e.id, e]));
  const units = new Map(data.items.map((i) => [i.id, i.baseUnit]));
  const expected = new Map<string, Map<string, number>>();
  const movementType = {
    bill: 'SALE',
    refund: 'STOCK_IN',
    delivery: 'STOCK_IN',
    purchaseReturn: 'RETURN_OUT',
  } as const;
  const refunds = new Map<string, Entry[]>();
  const received = new Map<string, Map<string, number>>();
  for (const e of data.book) {
    if (e.kind === 'collection' || e.kind === 'payment') {
      if (e.lines.length || e.discount || e.mode === 'Credit')
        throw Error('Invalid settlement');
      continue;
    }
    const quantities = new Map(e.lines.map((l) => [l.item, l.qty]));
    if (
      !e.lines.length ||
      quantities.size !== e.lines.length ||
      e.lines.some((l) => units.get(l.item) !== l.unit) ||
      subtotal(e.lines) - e.discount !== e.total ||
      (e.discount && e.kind !== 'bill' && e.kind !== 'refund')
    )
      throw Error('Invalid document total or lines');
    if (e.kind === 'order') continue;
    expected.set(e.id, quantities);
    if (e.kind === 'bill') continue;
    const base = e.against && documents.get(e.against);
    const parent =
      e.kind === 'refund'
        ? 'bill'
        : e.kind === 'delivery'
          ? 'order'
          : 'delivery';
    if (!base || base.kind !== parent || base.party !== e.party)
      throw Error('Invalid original document');
    if (e.kind === 'refund') {
      if (e.mode !== base.mode || e.phone !== base.phone)
        throw Error('Invalid refund party');
      const group = refunds.get(base.id) ?? [];
      group.push(e);
      refunds.set(base.id, group);
    }
    const totals = received.get(base.id) ?? new Map<string, number>();
    for (const line of e.lines) {
      const original = base.lines.find((l) => l.item === line.item);
      const qty = (totals.get(line.item) ?? 0) + line.qty;
      if (
        !original ||
        original.price !== line.price ||
        original.priceQty !== line.priceQty ||
        qty > original.qty ||
        (e.kind === 'refund' && original.cost !== line.cost)
      )
        throw Error('Invalid quantity or price against original');
      totals.set(line.item, qty);
    }
    received.set(base.id, totals);
  }

  for (const [id, rows] of refunds) {
    const bill = documents.get(id)!;
    const byItem = new Map<string, Line[]>();
    for (const row of rows)
      for (const line of row.lines) {
        const parts = byItem.get(line.item) ?? [];
        parts.push(line);
        byItem.set(line.item, parts);
      }
    for (const parts of byItem.values()) {
      let prior = 0;
      for (const part of parts.sort(
        (a, b) => (a.prior ?? 0) - (b.prior ?? 0),
      )) {
        if ((part.prior ?? 0) !== prior)
          throw Error('Overlapping or missing refund');
        prior += part.qty;
      }
    }
    const returned = rows.reduce((sum, row) => sum + BigInt(row.total), 0n);
    const discount = rows.reduce((sum, row) => sum + BigInt(row.discount), 0n);
    const gross = BigInt(subtotal(bill.lines));
    if (
      returned > BigInt(bill.total) ||
      discount !==
        ((returned + discount) * BigInt(bill.discount) + gross / 2n) / gross
    )
      throw Error('Invalid refund allocation');
  }

  for (const m of data.movements) {
    if (!m.note?.startsWith('book:')) continue;
    const id = m.note.slice(5);
    const lines = expected.get(id);
    const kind = documents.get(id)?.kind;
    if (
      !lines ||
      !kind ||
      kind === 'collection' ||
      kind === 'payment' ||
      kind === 'order' ||
      movementType[kind] !== m.type ||
      lines.get(m.itemId) !== m.qty
    )
      throw Error('Stock movement does not match document');
    lines.delete(m.itemId);
  }
  for (const lines of expected.values())
    if (lines.size) throw Error('Missing document movement');
}
