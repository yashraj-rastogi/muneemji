import { test, expect } from 'vitest';
import { plan } from './plan';
import { getCatalogueForShopType, convertCatalogueToItem } from '../catalogue';
import { calculateReorder } from './reorder';
import type { Movement } from '../db/schema';
test('prefer missed demand and skip expiry risks or missing costs', () => {
  const rows = getCatalogueForShopType('kirana')
    .slice(0, 4)
    .map((entry, i) => {
      const item = convertCatalogueToItem(entry);
      item.costPricePaise = i === 3 ? undefined : 5000;
      return {
        ...calculateReorder(
          item,
          { qty: 0, negative: false, confidence: 'counted', baselineAt: 0 },
          { daysOfData: 0, confidence: 'low', perDay: 0 },
        ),
        suggestedQty: 1000,
      };
    });
  const m: Movement = {
    id: 'x',
    shopId: 'local',
    source: 'tap',
    type: 'MISSED',
    at: Date.now(),
    itemId: rows[1].item.id,
    qty: 1,
  };
  const moves = new Map<string, Movement[]>([
    [m.itemId, [m]],
    [
      rows[2].item.id,
      [{ ...m, type: 'STOCK_IN', batch: { expiry: '2020-01' } }],
    ],
  ]);
  expect(plan(5000, rows, moves, {}).chosen).toEqual(new Set([m.itemId]));
  expect(plan(50000, rows, moves, {}).spend).toBe(10000);
  expect(plan(4000, rows, moves, { [m.itemId]: 500 }).spend).toBe(2500);
});

import { season } from './season';
test('festival comparison uses two completed weeks and no fabricated history', () => {
  const sale = (d: number): Movement => ({
    id: String(d),
    itemId: 'a',
    at: +new Date(2024, 0, d),
    type: 'SALE',
    qty: 10,
    source: 'tap',
    shopId: 'local',
  });
  expect(season([sale(12)], '2024-01-15')).toBeNull();
  expect(season([sale(1), sale(8), sale(14), sale(15)], '2024-01-15')).toEqual([
    { id: 'a', previous: 10, last: 20, change: 100 },
  ]);
});
