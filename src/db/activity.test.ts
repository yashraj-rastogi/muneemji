import 'fake-indexeddb/auto';
import { test, expect, vi } from 'vitest';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { db } from './schema';
import { recordCount, recordSale, voidMovement } from './ledger';
import { timeline, quickTotals } from '../domain/activity';
import { reconcileAlerts } from '../services/alerts';
import { notifyLowOrOutOfStock } from '../services/notifications';
import { snapshot } from './backup';
import { post } from './book';
vi.mock('../services/notifications', () => ({
  updateAppBadge: vi.fn(),
  notifyLowOrOutOfStock: vi.fn(async () => {}),
}));
test('price snapshots, barcode sales, reversals and bill deduplication', async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
  await db.items.put(item);
  await recordCount(item.id, 10000);
  await recordSale(item.id, 100);
  await db.items.update(item.id, {
    sellPricePaise: 4600,
    costPricePaise: 3800,
  });
  const tap = await recordSale(item.id, 500);
  await recordSale(item.id, 1000, 'scan');
  await post({
    id: 'bill01',
    at: 0,
    kind: 'bill',
    party: '',
    phone: '',
    mode: 'Cash',
    total: 5000,
    discount: 0,
    lines: [
      { item: item.id, name: 'Sugar', price: 5000, unit: 'g', qty: 1000 },
    ],
  });
  const data = await snapshot();
  expect(quickTotals(data.movements, 0)).toEqual({
    revenue: 6900,
    cost: 5700,
    priced: 2,
    unpriced: 1,
  });
  const events = timeline(data.book, data.movements, data.items, 'en');
  expect(events.map((e) => e.kind).sort()).toEqual([
    'COUNT',
    'barcode',
    'bill',
    'quick',
    'quick',
  ]);
  await voidMovement(tap.id);
  expect(quickTotals(await db.movements.toArray(), 0).revenue).toBe(4600);
});
test('one notification per threshold transition, including after restock', async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[1]);
  item.minQty = 2;
  await db.items.put(item);
  await recordCount(item.id, 3);
  await reconcileAlerts('en');
  await recordSale(item.id, 1, 'scan');
  await Promise.all([reconcileAlerts('en'), reconcileAlerts('en')]);
  await recordSale(item.id, 1);
  await reconcileAlerts('en');
  expect(notifyLowOrOutOfStock).toHaveBeenCalledTimes(1);
  await recordSale(item.id, 1);
  await reconcileAlerts('en');
  expect(notifyLowOrOutOfStock).toHaveBeenCalledTimes(2);
  await recordCount(item.id, 4);
  await reconcileAlerts('en');
  await recordSale(item.id, 2);
  await reconcileAlerts('en');
  expect(notifyLowOrOutOfStock).toHaveBeenCalledTimes(3);
  expect((await db.alerts.toArray()).filter((a) => a.active)).toHaveLength(1);
});
