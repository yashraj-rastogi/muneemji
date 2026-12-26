import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db } from './schema';
import { csv, restore, snapshot, validateBackup } from './backup';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { recordCount, recordSale, voidMovement } from './ledger';

test('restore preserves stock history, rejects corrupt data and cannot overwrite another shop',async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
  await db.items.add(item);
  await recordCount(item.id,100);
  await voidMovement((await recordSale(item.id,10)).id);
  const backup = JSON.parse(JSON.stringify(await snapshot()));
  expect(csv(backup)).toContain(',100,');
  expect(()=>validateBackup({...backup,version:2})).toThrow();
  expect(()=>validateBackup({...backup,items:[]})).toThrow();
  expect(()=>validateBackup({...backup,items:[item,item]})).toThrow();
  await db.items.clear();
  await db.movements.clear();
  await restore(backup);
  expect((await snapshot()).movements).toEqual(backup.movements);
  await expect(restore(backup)).rejects.toThrow('Occupied');
  expect(await db.movements.count()).toBe(3);
});
