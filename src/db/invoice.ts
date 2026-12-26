import { db } from './schema';
import { recordStockIn } from './ledger';
import type { MatchedBillRow } from '../domain/billMatching';

export function approved(row: MatchedBillRow) {
  return row.matchedItem && row.isConfirmed && !row.needsReview &&
    Number.isSafeInteger(row.convertedBaseQty) && (row.convertedBaseQty ?? 0) > 0;
}

export async function fileKey(file: Blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export async function commitInvoice(key: string, rows: MatchedBillRow[]) {
  if (!key || !rows.length || !rows.every(approved)) throw new Error('Unresolved invoice');
  return db.transaction('rw', db.items, db.movements, db.settings, db.photoQueue, async () => {
    const receipt = 'invoice:' + key;
    if (await db.settings.get(receipt)) return false;
    for (const row of rows) {
      const item = await db.items.get(row.matchedItem!.id);
      if (!item || item.archived || item.baseUnit !== row.matchedItem!.baseUnit) {
        throw new Error('Inventory changed');
      }
      await recordStockIn(item.id, row.convertedBaseQty!, 'gemma');
    }
    await db.settings.add({ key: receipt, value: Date.now() });
    await db.photoQueue.delete(key);
    return true;
  });
}
