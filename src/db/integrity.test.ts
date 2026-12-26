import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, test } from 'vitest';
import { db, demoDb, MuneemJiDB } from './schema';
import { clearDemoData, generateDemoData } from '../seed/generateDemo';
import { recordSale, voidMovement } from './ledger';

test('upgrade a populated v1 ledger without replacing opening records', async () => {
  const old = new Dexie('migration');
  old.version(1).stores({ movements: 'id, shopId, itemId, [itemId+at], at, type' });
  const record = { id: 'a', type: 'SALE', qty: 100, source: 'tap' };
  await old.table('movements').add(record);
  old.close();
  const upgraded = new MuneemJiDB('migration');
  expect(await upgraded.movements.where('source').equals('tap').first()).toEqual(record);
  await upgraded.delete();
});

test('concurrent undo is idempotent and cannot undo a reversal', async () => {
  const sale = await recordSale('milk', 100);
  const [a,b] = await Promise.all([voidMovement(sale.id), voidMovement(sale.id)]);
  expect(a.id).toBe(b.id);
  await expect(voidMovement(a.id)).rejects.toThrow();
});

test.each([NaN, Infinity, 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid quantity %s', async qty => {
  await expect(recordSale('milk', qty)).rejects.toThrow();
});

test('seeding, reseeding and clearing never touch the merchant database', async () => {
  await db.settings.put({ key: 'shopType', value: 'hardware' });
  const before = await db.movements.toArray();
  for (const shop of ['kirana','hardware','stationery','general'] as const) {
    await generateDemoData(shop);
    expect(await demoDb.movements.where('source').equals('seed').count()).toBeGreaterThan(0);
    expect((await demoDb.settings.get('shopType'))?.value).toBe(shop);
  }
  await clearDemoData();
  expect(await demoDb.items.count()).toBe(0);
  expect(await demoDb.movements.count()).toBe(0);
  expect(await db.movements.toArray()).toEqual(before);
  expect((await db.settings.get('shopType'))?.value).toBe('hardware');
});
