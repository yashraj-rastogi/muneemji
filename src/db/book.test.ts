import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db } from './schema';
import { post, balance } from './book';
import { snapshot, restore } from './backup';
import { recordCount } from './ledger';
import { getStockState } from '../domain/stock';
import { getCatalogueForShopType, convertCatalogueToItem } from '../catalogue';
import { type Entry, value, paise } from '../domain/trade';

test('bills, collections, full refunds and partial purchase receipts survive restore', async () => {
  const [a, b] = getCatalogueForShopType('kirana')
    .slice(0, 2)
    .map((i) => convertCatalogueToItem(i));
  await db.items.bulkAdd([a, b]);
  await recordCount(a.id, 1000);
  await recordCount(b.id, 0);
  const qty = async () =>
    getStockState(await db.movements.where('itemId').equals(a.id).toArray())
      .qty;
  const line = {
    item: a.id,
    name: 'Sugar',
    unit: a.baseUnit,
    qty: 500,
    price: 4600,
  };
  expect(value(line)).toBe(2300);
  expect(paise('0.015')).toBeNaN();
  const bill: Entry = {
    id: '1',
    at: 0,
    party: 'Asha',
    phone: '',
    mode: 'Credit',
    total: 2200,
    kind: 'bill',
    discount: 100,
    lines: [line],
  };
  await expect(
    post({ ...bill, total: 4500, lines: [line, { ...line, item: b.id }] }),
  ).rejects.toThrow('INSUFFICIENT');
  expect(await qty()).toBe(1000);
  await post(bill);
  expect(await qty()).toBe(500);
  await expect(post(bill)).rejects.toThrow();
  expect(await qty()).toBe(500);
  await post({ ...bill, kind: 'refund', against: '1', id: '2' });
  expect(await qty()).toBe(1000);
  await expect(
    post({ ...bill, kind: 'refund', against: '1', id: '3' }),
  ).rejects.toThrow();
  await post({ ...bill, id: '4' });
  const collection: Entry = {
    ...bill,
    id: '5',
    kind: 'collection',
    total: 1200,
    discount: 0,
    lines: [],
    mode: 'UPI',
  };
  await post(collection);
  await expect(post({ ...collection, id: '6' })).rejects.toThrow();
  const order: Entry = {
    ...bill,
    id: '7',
    kind: 'order',
    discount: 0,
    total: 2300,
  };
  await post(order);
  expect(await qty()).toBe(500);
  const delivery: Entry = {
    ...order,
    id: '8',
    kind: 'delivery',
    against: '7',
    total: 1380,
    lines: [{ ...line, qty: 300 }],
  };
  await post(delivery);
  await expect(post({ ...delivery, id: '9' })).rejects.toThrow();
  expect(await qty()).toBe(800);
  await post({
    ...delivery,
    kind: 'purchaseReturn',
    against: '8',
    id: '10',
    total: 460,
    lines: [{ ...line, qty: 100 }],
  });
  await post({ ...collection, kind: 'payment', id: '11', total: 420 });
  const backup = await snapshot();
  for (const table of db.tables) await table.clear();
  await restore(backup);
  expect(await qty()).toBe(700);
  const entries = await db.book.toArray();
  expect(balance(entries, 'Asha')).toBe(1000);
  expect(balance(entries, 'Asha', true)).toBe(500);
});
