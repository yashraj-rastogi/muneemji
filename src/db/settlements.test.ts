import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db } from './schema';
import { post } from './book';
import { recordCount } from './ledger';
import { snapshot, validateBackup, restore, recoveryCopy } from './backup';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { checkBalances, BalanceError } from '../domain/balances';
import { unseal } from '../services/vault';
import type { Entry } from '../domain/trade';

const base: Entry = {
  id: 'sale', party: 'Asha', phone: '', at: 1, kind: 'bill', mode: 'Credit',
  total: 900, discount: 0, lines: [],
};
const collection: Entry = { ...base, id: 'paid', at: 2, kind: 'collection', mode: 'Cash', total: 100 };
const delivery: Entry = { ...base, id: 'received', kind: 'delivery' };
const payment: Entry = { ...collection, id: 'sent', kind: 'payment' };

test('separates customer and supplier accounts and excludes cash sales', () => {
  expect(() => checkBalances([delivery, collection])).toThrow(BalanceError);
  expect(() => checkBalances([base, payment])).toThrow(BalanceError);
  expect(() => checkBalances([{ ...base, mode: 'Cash' }, collection])).toThrow(BalanceError);
  expect(() => checkBalances([base, { ...collection, party: 'Other' }])).toThrow(BalanceError);
  expect(() => checkBalances([delivery, { ...payment, total: 901 }])).toThrow(BalanceError);
});

test('partial payments, returns, chronology and simultaneous postings', () => {
  const refund: Entry = { ...base, at: 3, kind: 'refund', total: 800 };
  const returned: Entry = { ...refund, kind: 'purchaseReturn' };
  expect(() => checkBalances([refund, collection, returned, payment, delivery, base])).not.toThrow();
  expect(() => checkBalances([base, collection, { ...refund, total: 801 }])).toThrow();
  expect(() => checkBalances([delivery, payment, { ...returned, total: 801 }])).toThrow();
  expect(() => checkBalances([collection, { ...base, at: 2 }])).not.toThrow();
  expect(() => checkBalances([collection, { ...base, at: 3 }])).toThrow();
});

test('rejects ₹19 on ₹9 in preview and restore, with encrypted repair export', async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
  await db.items.add(item);
  await recordCount(item.id, 2000);
  await post({ ...base, lines: [{ item: item.id, name: 'Sugar', price: 900, qty: 1000, unit: 'g' }] });
  await post(collection);
  const data = await snapshot();
  expect(data.version).toBe(2);
  data.book.find(e => e.kind === 'collection')!.total = 1900;
  expect(() => validateBackup(data)).toThrow(BalanceError);
  await db.book.update('paid', { total: 1900 });
  await expect(snapshot()).rejects.toThrow(BalanceError);
  const pass = 'local test only';
  const review = await unseal(await recoveryCopy(pass), pass);
  expect(review.records.book).toHaveLength(2);
  expect(() => validateBackup(review)).toThrow();
  for (const table of db.tables) await table.clear();
  await expect(restore(data)).rejects.toThrow(BalanceError);
  for (const table of db.tables) expect(await table.count()).toBe(0);
});
