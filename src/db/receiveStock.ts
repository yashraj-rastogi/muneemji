import { db, type Item } from './schema';
import { recordStockIn } from './ledger';
import { parsePrice, priceDraft, type PriceDraft } from '../domain/saleRate';

export function receiveStock(item: Item, qty: number, expiry: string, draft: PriceDraft) {
  return db.transaction('rw', db.items, db.movements, async () => {
    const current = await db.items.get(item.id);
    if (!current || current.archived || current.baseUnit !== item.baseUnit) throw Error('Product changed');
    const original = priceDraft(item.baseUnit, item);
    const latest = priceDraft(current.baseUnit, current);
    const fields = ['price', 'quantity', 'tap'] as const;
    if (fields.some(k => draft[k] !== original[k])) {
      if (fields.some(k => latest[k] !== original[k])) throw Error('Price changed');
      const pricing = parsePrice(draft, current.baseUnit, current.mrpPaise);
      if (!pricing) throw Error('Invalid price');
      await db.items.update(item.id, pricing);
    }
    return recordStockIn(item.id, qty, 'chips', expiry ? { expiry } : undefined);
  });
}
