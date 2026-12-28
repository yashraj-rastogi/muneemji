import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { db } from './schema';
import { post } from './book';
import { recordCount, recordSale } from './ledger';
import { snapshot, restore, validateBackup } from './backup';
import { quoteRefund } from '../domain/refunds';
import { parsePrice } from '../domain/saleRate';
import { subtotal, value, type Entry } from '../domain/trade';

const product = {
  ...convertCatalogueToItem(getCatalogueForShopType('kirana')[0]),
  baseUnit: 'pcs' as const,
  ...parsePrice({ price: '10', quantity: '3', tap: '3' }, 'pcs')!,
  costPricePaise: 200,
  mrpPaise: 334,
};
const line = { item: product.id, name: 'Candy', unit: product.baseUnit, price: 1000, priceQty: 3, qty: 3 };
const bill: Entry = {
  id: 'bill', kind: 'bill', mode: 'Cash', at: 0, party: 'Asha', phone: '',
  discount: 0, total: 1000, lines: [line],
};

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  await db.items.add(product);
  await recordCount(product.id, 30);
});

test.each(['Cash', 'UPI', 'Credit'] as const)('%s override is limited to the bill', async mode => {
  await post({ ...bill, mode, total: 900, lines: [{ ...line, price: 900 }] });
  expect((await recordSale(product.id, 3)).salePaise).toBe(1000);
  expect((await db.items.get(product.id))?.saleRate).toEqual(product.saleRate);
});

test('exact rate survives backup and cumulative returns close to the paise', async () => {
  expect(subtotal([{ ...line, qty: 6 }])).toBe(2000);
  expect(value(line, product.costPricePaise)).toBe(600);
  expect(value({ ...line, priceQty: undefined, price: 333 })).toBe(999);
  await post(bill);
  const data = await snapshot();
  expect(data.version).toBe(3);
  expect(() => validateBackup({ ...data, version: 2 })).toThrow();
  for (const table of db.tables) await table.clear();
  await restore(JSON.parse(JSON.stringify(data)));
  const saved = (await db.book.get(bill.id))!;
  const amounts = [];
  for (let n = 1; n <= 3; n++) {
    const quote = quoteRefund(saved, await db.book.toArray(), [{ item: product.id, qty: 1 }]);
    amounts.push(quote.total);
    await post({ ...saved, ...quote, id: 'return' + n, kind: 'refund', against: saved.id });
  }
  expect(amounts).toEqual([333, 334, 333]);
  expect((await snapshot()).book).toHaveLength(4);
});

test('checks MRP on the exact rate and leaves inventory unchanged', async () => {
  await db.items.update(product.id, { mrpPaise: 333 });
  await expect(post(bill)).rejects.toThrow('Price exceeds MRP');
  expect(await db.movements.count()).toBe(1);
});

test('weighted price scales independently of cost', () => {
  for (const unit of ['g', 'ml'] as const) {
    const row = { ...line, unit, qty: 500, price: 1200, priceQty: 250 };
    expect(value(row)).toBe(2400);
    expect(value(row, 3800)).toBe(1900);
  }
});
