import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db } from './schema';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { recordSale } from './ledger';
import { restore, snapshot, validateBackup } from './backup';
import { receiveStock } from './receiveStock';
import { parsePrice, priceDraft, salePrice } from '../domain/saleRate';

test('one-tap prices scale from grams and millilitres and respect MRP', () => {
  const draft = { price: '12.50', quantity: '250', tap: '500' };
  for (const unit of ['g', 'ml'] as const) {
    expect(parsePrice(draft, unit, 5000)?.sellPricePaise).toBe(5000);
    expect(parsePrice(draft, unit, 4999)).toBeNull();
  }
  for (const quantity of ['0', '1.2', '-1', '1e2', ''])
    expect(parsePrice({ ...draft, quantity }, 'pcs')).toBeNull();
  expect(parsePrice({ price: '1000000', quantity: '1', tap: '100000000' }, 'pcs')).toBeNull();
  expect(parsePrice({ ...draft, price: '' }, 'pcs')?.saleRate).toBeUndefined();
});

test('pack price survives restore and is rounded once per sale', async () => {
  const item = { ...convertCatalogueToItem(getCatalogueForShopType('kirana')[0]), baseUnit: 'pcs' as const, defaultSaleQty: 1 };
  await db.items.add(item);
  const draft = { price: '10', quantity: '3', tap: '3' };
  await expect(receiveStock(item, 0, '', draft)).rejects.toThrow();
  expect((await db.items.get(item.id))?.saleRate).toBeUndefined();
  await receiveStock(item, 12, '2028-05', draft);
  const current = (await db.items.get(item.id))!;
  expect(priceDraft('pcs', current)).toEqual(draft);
  expect(salePrice(current, 1)).toBe(333);
  expect((await recordSale(item.id, current.defaultSaleQty)).salePaise).toBe(1000);
  await expect(receiveStock(item, 10, '', { ...draft, price: '15' })).rejects.toThrow('Price changed');
  expect(await db.movements.count()).toBe(2);
  const data = await snapshot();
  for (const table of db.tables) await table.clear();
  await restore(data);
  expect((await recordSale(item.id, 6, 'scan')).salePaise).toBe(2000);
  data.items[0].sellPricePaise = 1;
  expect(() => validateBackup(data)).toThrow('Invalid selling rate');
  await receiveStock(current, 5, '', { ...draft, price: '' });
  expect((await recordSale(item.id, 1)).salePaise).toBeUndefined();
});
