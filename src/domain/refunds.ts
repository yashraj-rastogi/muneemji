import { subtotal, type Entry, type Line } from './trade';

export function remainingLines(bill: Entry, history: Entry[]) {
  const returned = new Map<string, number>();
  for (const row of history) {
    if (row.kind !== 'refund' || row.against !== bill.id) continue;
    for (const l of row.lines) returned.set(l.item, (returned.get(l.item) ?? 0) + l.qty);
  }
  return bill.lines.map(l => {
    const prior = returned.get(l.item) ?? 0;
    return { ...l, qty: l.qty - prior, ...(prior ? { prior } : {}) };
  }).filter(l => l.qty > 0);
}

// Allocate the original discount cumulatively so the last return settles every paise.
export function quoteRefund(bill: Entry, history: Entry[], request: Pick<Line, 'item' | 'qty'>[]) {
  const left = remainingLines(bill, history);
  const lines = request.map(({ item, qty }) => {
    const line = left.find(l => l.item === item);
    if (!line || !Number.isSafeInteger(qty) || qty <= 0 || qty > line.qty)
      throw Error('Check return quantity');
    return { ...line, qty };
  });
  if (!lines.length || new Set(lines.map(l => l.item)).size !== lines.length)
    throw Error('Check return items');
  const gross = subtotal(bill.lines);
  const before = gross - subtotal(left);
  const amount = subtotal(lines);
  const after = before + amount;
  const allocated = (n: number) =>
    Number((BigInt(n) * BigInt(bill.discount) + BigInt(Math.floor(gross / 2))) / BigInt(gross));
  const discount = allocated(after) - allocated(before);
  const total = amount - discount;
  const complete = lines.length === left.length &&
    lines.every(l => left.some(r => r.item === l.item && r.qty === l.qty));
  if (total <= 0 || (!complete && after - allocated(after) >= bill.total))
    throw Error('Combine small returns');
  return { lines, discount, total };
}
