import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db } from './schema';
import { commitInvoice } from './invoice';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import type { MatchedBillRow } from '../domain/billMatching';

const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
const row: MatchedBillRow = {
  id: 'a', matchedItem: item, rawText: 'test', nameGuess: 'test', matchScore: 0,
  convertedBaseQty: 10, needsReview: false, isConfirmed: true,
  extractedQty: 10, extractedUnit: item.baseUnit,
};

test('block uncertain, invalid and unmatched lines', async () => {
  for (const patch of [{needsReview:true}, {isConfirmed:false}, {matchedItem:null},
    {convertedBaseQty:0}, {convertedBaseQty:0.2}, {convertedBaseQty:Infinity}]) {
    await expect(commitInvoice('x', [{...row,...patch}])).rejects.toThrow('Unresolved');
  }
});

test('failure on a later line rolls back earlier writes and permits a retry', async () => {
  await db.items.put(item);
  await expect(commitInvoice('same', [row, {...row, matchedItem:{...item,id:'removed'}}])).rejects.toThrow('Inventory');
  expect(await db.movements.count()).toBe(0);
  const results = await Promise.all([commitInvoice('same',[row]), commitInvoice('same',[row])]);
  expect(results.sort()).toEqual([false,true]);
  expect(await db.movements.count()).toBe(1);
});
