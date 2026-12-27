import { quoteRefund } from '../domain/refunds';
import { db } from './schema';
import { entrySchema, subtotal, type Entry } from '../domain/trade';
import { recordSale, recordStockIn } from './ledger';
import { phoneNumber } from '../domain/share';

export function balance(entries: Entry[], party: string, supplier = false) {
  return entries
    .filter((e) => e.party === party)
    .reduce((n, e) => {
      if (supplier)
        return (
          n +
          (e.kind === 'delivery'
            ? e.total
            : ['payment', 'purchaseReturn'].includes(e.kind)
              ? -e.total
              : 0)
        );
      if (e.kind === 'collection') return n - e.total;
      return (
        n +
        (e.mode !== 'Credit'
          ? 0
          : e.kind === 'bill'
            ? e.total
            : e.kind === 'refund'
              ? -e.total
              : 0)
      );
    }, 0);
}

export function post(input: Entry) {
  return db.transaction('rw', db.book, db.items, db.movements, async () => {
    const e = entrySchema.parse(input);
    e.at = Date.now();
    e.party = e.party.trim();
    if (e.phone && !phoneNumber(e.phone)) throw Error('Check mobile number');
    if (
      !e.party &&
      (e.mode === 'Credit' || !['bill', 'refund'].includes(e.kind))
    )
      throw Error('Enter a customer or supplier name');
    const history = await db.book.toArray();
    const supplier = [
      'order',
      'delivery',
      'payment',
      'purchaseReturn',
    ].includes(e.kind);
    if (e.phone) e.phone = phoneNumber(e.phone);
    if (
      e.party &&
      e.phone &&
      history.some(
        (h) =>
          h.party === e.party &&
          h.phone &&
          phoneNumber(h.phone) !== e.phone &&
          supplier ===
            ['order', 'delivery', 'payment', 'purchaseReturn'].includes(h.kind),
      )
    )
      throw Error(
        'Name already used with a different phone. Add a distinguishing name.',
      );
    if (
      e.kind === 'purchaseReturn' &&
      balance(history, e.party, true) < e.total
    )
      throw Error('Reconcile supplier payment before returning');
    const previous = history.find((row) => row.id === e.against);
    const paid = e.kind === 'payment' || e.kind === 'collection';
    if (paid) {
      if (
        e.lines.length ||
        e.discount ||
        e.mode === 'Credit' ||
        e.total > balance(history, e.party, e.kind === 'payment')
      )
        throw Error('Check outstanding balance');
    } else {
      if (
        !e.lines.length ||
        new Set(e.lines.map((l) => l.item)).size !== e.lines.length ||
        subtotal(e.lines) - e.discount !== e.total
      )
        throw Error('Check total and items');
      if (e.discount && !['bill', 'refund'].includes(e.kind))
        throw Error('Discounts apply to bills only');
    }
    if (e.kind === 'refund') {
      if (
        previous?.kind !== 'bill' ||
        previous.party !== e.party ||
        previous.phone !== e.phone ||
        previous.mode !== e.mode
      ) throw Error('Check original bill');
      const quote = quoteRefund(previous, history, e.lines);
      if (quote.total !== e.total || quote.discount !== e.discount ||
          JSON.stringify(quote.lines) !== JSON.stringify(e.lines))
        throw Error('Return changed. Review the remaining items.');
      if (e.mode === 'Credit' && balance(history, e.party) < e.total)
        throw Error('Credit already paid. Reconcile payment before return.');
    }
    for (const l of e.lines) {
      const item = await db.items.get(l.item);
      if (!item || item.baseUnit !== l.unit || item.archived)
        throw Error('Check product and unit');
      if(e.kind==='bill'){
        if(item.mrpPaise && l.price>item.mrpPaise) throw Error('Price exceeds MRP for '+l.name);
        l.cost=item.costPricePaise;
      }
      if (e.kind === 'delivery' || e.kind === 'purchaseReturn') {
        const parent = e.kind === 'delivery' ? 'order' : 'delivery';
        const base = previous?.lines.find((row) => row.item === l.item);
        const done = history
          .filter((row) => row.against === e.against)
          .reduce(
            (n, row) =>
              n + (row.lines.find((line) => line.item === l.item)?.qty ?? 0),
            0,
          );
        if (
          !previous ||
          previous.kind !== parent ||
          previous.party !== e.party ||
          !base ||
          base.price !== l.price ||
          done + l.qty > base.qty
        )
          throw Error('Quantity exceeds remaining order');
      }
      if (e.kind === 'bill' || e.kind === 'purchaseReturn') {
        const row = await recordSale(l.item, l.qty);
        await db.movements.update(row.id, {
          note: 'book:' + e.id,
          ...(e.kind === 'purchaseReturn'
            ? { type: 'RETURN_OUT' as const, source: 'system' as const }
            : {}),
        });
      } else if (e.kind === 'delivery' || e.kind === 'refund') {
        const row = await recordStockIn(l.item, l.qty);
        await db.movements.update(row.id, { note: 'book:' + e.id });
      }
      if (e.kind === 'bill')
        await db.items.update(l.item, { sellPricePaise: l.price, ...(item.sellPricePaise !== l.price ? { saleRate: undefined } : {}) });
      if (e.kind === 'delivery')
        await db.items.update(l.item, { costPricePaise: l.price });
    }
    await db.book.add(e);
    return e;
  });
}
