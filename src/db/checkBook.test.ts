import 'fake-indexeddb/auto';
import { beforeAll, expect, test } from 'vitest';
import { db } from './schema';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { recordCount } from './ledger';
import { post } from './book';
import { quoteRefund } from '../domain/refunds';
import { snapshot, restore, validateBackup, type Backup } from './backup';

let copy: Backup;
beforeAll(async () => {
  const item = convertCatalogueToItem(getCatalogueForShopType('kirana')[0]);
  await db.items.add(item);
  await recordCount(item.id, 1000);
  const bill = await post({
    id: 'sale',
    kind: 'bill',
    mode: 'Credit',
    party: 'Asha',
    phone: '',
    at: 0,
    total: 4500,
    discount: 101,
    lines: [
      { item: item.id, unit: 'g', qty: 1000, name: 'Sugar', price: 4601 },
    ],
  });
  for (const id of ['second-key', 'first-key']) {
    const quote = quoteRefund(bill, await db.book.toArray(), [
      { item: item.id, qty: 500 },
    ]);
    await post({ ...bill, ...quote, id, kind: 'refund', against: bill.id });
  }
  copy = JSON.parse(JSON.stringify(await snapshot()));
  for (const table of db.tables) await table.clear();
});

test('valid split returns can be checked without writing records or relying on order', async () => {
  expect(validateBackup(copy).book).toHaveLength(3);
  expect(
    validateBackup({ ...copy, book: [...copy.book].reverse() }).book,
  ).toHaveLength(3);
  expect(await db.book.count()).toBe(0);
});

const corruptions: Record<string, (data: Backup) => void> = {
  'changed movement quantity': (data) => {
    data.movements.find((m) => m.note === 'book:sale')!.qty++;
  },
  'missing stock posting': (data) => {
    data.movements = data.movements.filter((m) => m.note !== 'book:sale');
  },
  'duplicate posting': (data) => {
    data.movements.push({
      ...data.movements.find((m) => m.note === 'book:sale')!,
      id: 'duplicate',
    });
  },
  'wrong direction': (data) => {
    data.movements.find((m) => m.note === 'book:sale')!.type = 'STOCK_IN';
  },
  'voided sale': (data) => {
    const sale = data.movements.find((m) => m.note === 'book:sale')!;
    data.movements.push({
      ...sale,
      id: 'void',
      note: undefined,
      refId: sale.id,
      type: 'VOID',
      qty: 0,
    });
  },
  'wrong customer': (data) => {
    data.book.find((e) => e.kind === 'refund')!.party = 'Other';
  },
  'wrong discount': (data) => {
    const row = data.book.find((e) => e.kind === 'refund')!;
    row.discount++;
    row.total--;
  },
  'overlapping returns': (data) => {
    const row = data.book.find((e) => e.lines[0].prior)!;
    delete row.lines[0].prior;
    row.total++;
  },
  'changed bill total': (data) => {
    data.book.find((e) => e.kind === 'bill')!.total++;
  },
};
test.each(Object.entries(corruptions))(
  'restore refuses %s before writing',
  async (_, corrupt) => {
    const broken = structuredClone(copy);
    corrupt(broken);
    await expect(restore(broken)).rejects.toThrow();
    for (const table of db.tables) expect(await table.count()).toBe(0);
  },
);
