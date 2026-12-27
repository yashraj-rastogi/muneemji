import 'fake-indexeddb/auto';
import { test, expect } from 'vitest';
import { db } from './schema';
import { post, balance } from './book';
import { quoteRefund, remainingLines } from '../domain/refunds';
import { recordCount } from './ledger';
import { snapshot, restore } from './backup';
import { getStockState } from '../domain/stock';
import { getCatalogueForShopType, convertCatalogueToItem } from '../catalogue';

test('split discounted credit return survives restore and settles exactly once', async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
  await db.items.add(item);
  await recordCount(item.id, 1000);
  const stock = async () => getStockState(await db.movements.toArray()).qty;
  const bill = await post({
    id: 'bill', at: 0, party: 'Asha', mode: 'Credit', phone: '', kind: 'bill',
    lines: [{ item: item.id, name: 'Sugar', unit: 'g', price: 4601, qty: 1000 }],
    discount: 101, total: 4500,
  });
  const refund = (id: string, qty: number, history = [bill]) => ({
    ...bill, ...quoteRefund(bill, history, [{ item: item.id, qty }]),
    kind: 'refund' as const, id, against: bill.id,
  });
  const first = refund('r1', 500);
  await expect(post({ ...first, total: first.total + 1, discount: first.discount - 1 })).rejects.toThrow();
  await post(first);
  expect(await stock()).toBe(500);
  await expect(post(refund('stale', 500))).rejects.toThrow();
  expect(() => refund('over', 501, [first])).toThrow();
  const data = await snapshot();
  for (const table of db.tables) await table.clear();
  await restore(data);
  const final = refund('r2', 500, await db.book.toArray());
  await post(final);
  expect(first.total + final.total).toBe(4500);
  expect(first.discount + final.discount).toBe(101);
  expect(await stock()).toBe(1000);
  expect(balance(await db.book.toArray(), 'Asha')).toBe(0);
  expect(remainingLines(bill, await db.book.toArray())).toEqual([]);
  await expect(post({ ...final, id: 'again' })).rejects.toThrow();
});

test('mixed basket retains the original prices and splits a discount across products', () => {
  const bill = {
    id: 'mixed', at: 0, party: '', mode: 'Cash', phone: '', kind: 'bill',
    lines: [
      { item: 'a', name: 'Tea', unit: 'pcs', qty: 2, price: 500, cost: 300 },
      { item: 'b', name: 'Milk', unit: 'ml', qty: 500, price: 6000 },
    ],
    total: 3600, discount: 400,
  } as const;
  const original = { ...bill, lines: [...bill.lines] };
  const first = quoteRefund(original, [], [{ item: 'a', qty: 1 }]);
  expect(first.total).toBe(450);
  expect(first.lines[0].cost).toBe(300);
  const history = [{ ...original, ...first, kind: 'refund' as const, id: 'r', against: bill.id }];
  const rest = quoteRefund(original, history, remainingLines(original, history));
  expect(rest.total).toBe(3150);
  expect(rest.discount).toBe(350);
});
