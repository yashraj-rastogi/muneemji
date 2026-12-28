import { parsePrice, priceDraft } from '../domain/saleRate';
import { checkBook } from './checkBook';
import { entrySchema } from '../domain/trade';
import { z } from 'zod';
import { db, inDemo } from './schema';
import { getStockState } from '../domain/stock';

const id = z.string().min(1).max(300);
const count = z.number().int().nonnegative();
const text = z.string().max(500);
const shape = z.object({
  format: z.literal('MuneemJi'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  created: count,
  items: z.array(
    z.object({
      id,
      shopId: id,
      names: z.object({ en: text, hi: text, hinglish: text }),
      aliases: z.array(text),
      category: z.enum([
        'staples',
        'oil_ghee',
        'pulses',
        'spices',
        'snacks',
        'biscuits',
        'beverages',
        'dairy',
        'personal_care',
        'household',
        'stationery_paper',
        'stationery_writing',
        'hardware_tools',
        'hardware_fasteners',
        'electrical',
        'other',
      ]),
      baseUnit: z.enum(['g', 'ml', 'pcs']),
      defaultSaleQty: count.positive(),
      chips: z.array(count),
      minQty: count,
      createdAt: count,
      archived: z.boolean().optional(),
      hiddenByShopType: z.boolean().optional(),
      emoji: text.optional(),
      supplierId: id.optional(),
      catalogueId: id.optional(),
      packSize: count.optional(),
      mrpPaise: count.optional(),
      sellPricePaise: count.optional(),
      saleRate: z.object({ amount: count.positive().max(100000000), quantity: count.positive().max(100000000) }).optional(),
      costPricePaise: count.optional(),
    }),
  ),
  movements: z.array(
    z.object({
      id,
      shopId: id,
      itemId: id,
      type: z.enum([
        'SALE',
        'RETURN_OUT',
        'STOCK_IN',
        'COUNT',
        'KHATAM',
        'MISSED',
        'VOID',
      ]),
      qty: count,
      at: count,
      source: z.enum([
        'tap',
        'chips',
        'shelfwalk',
        'gemma',
        'scan',
        'seed',
        'system',
      ]),
      productName: text.optional(),
      salePaise: count.optional(),
      costPaise: count.optional(),
      refId: id.optional(),
      note: text.optional(),
      batch: z
        .object({ expiry: text.optional(), lot: text.optional() })
        .optional(),
    }),
  ),
  suppliers: z.array(
    z.object({
      id,
      shopId: id,
      name: text,
      leadTimeDays: count,
      whatsapp: text.optional(),
    }),
  ),
  barcodes: z.array(z.object({ code: id, itemId: id, createdAt: count })),
  book: z.array(entrySchema).default([]),
  settings: z.array(
    z.object({ key: id, value: z.union([text, count, z.boolean()]) }),
  ),
});
export type Backup = z.infer<typeof shape>;

export function validateBackup(input: unknown) {
  const data = shape.parse(input);
  if (
    (data.version >= 2 && !data.book.length) ||
    (data.version < 3 && data.book.some(e => e.lines.some(l => l.priceQty))) ||
    (data.version === 1 && data.book.length)
  )
    throw Error('Check backup version');
  for (const ids of [
    data.items.map((x) => x.id),
    data.movements.map((x) => x.id),
    data.suppliers.map((x) => x.id),
    data.book.map((x) => x.id),
    data.barcodes.map((x) => x.code),
    data.settings.map((x) => x.key),
  ]) {
    if (new Set(ids).size !== ids.length) throw new Error('Duplicate key');
  }
  const items = new Set(data.items.map((x) => x.id));
  for (const item of data.items) {
    if (!item.saleRate) continue;
    const parsed = parsePrice(priceDraft(item.baseUnit, item), item.baseUnit, item.mrpPaise);
    if (!parsed || parsed.sellPricePaise !== item.sellPricePaise)
      throw Error('Invalid selling rate');
  }
  checkBook(data);
  const ledger = new Map(data.movements.map((m) => [m.id, m]));
  for (const row of [...data.movements, ...data.barcodes]) {
    if (!items.has(row.itemId)) throw new Error('Missing product');
  }
  for (const m of data.movements) {
    if (m.type === 'VOID') {
      const target = ledger.get(m.refId ?? '');
      if (
        !target ||
        target.note?.startsWith('book:') ||
        target.type === 'VOID' ||
        target.itemId !== m.itemId
      )
        throw new Error('Invalid reversal');
    }
    if (
      ['VOID', 'KHATAM'].includes(m.type)
        ? m.qty !== 0
        : m.type !== 'COUNT' && !m.qty
    )
      throw new Error('Invalid quantity');
  }
  for (const { key, value } of data.settings) {
    const valid =
      key === 'lang'
        ? ['hi', 'en', 'hinglish'].includes(String(value))
        : key === 'shopType'
          ? ['kirana', 'hardware', 'general', 'stationery'].includes(
              String(value),
            )
          : key === 'shopName'
            ? typeof value === 'string'
            : ['onboardingDone', 'notificationsEnabled'].includes(key)
              ? typeof value === 'boolean'
              : (key === 'shelfWalkIndex' ||
                  /^invoice:[a-f0-9]{64}$/.test(key)) &&
                typeof value === 'number';
    if (!valid) throw new Error('Invalid setting');
  }
  return data;
}

async function readRecords() {
  if (inDemo) throw new Error('Demo');
  return db.transaction('r', db.tables, async () => {
    const book = await db.book.toArray();
    const hasRates = book.some(e => e.lines.some(l => l.priceQty));
    return {
      format: 'MuneemJi',
      version: hasRates ? 3 : book.length ? 2 : 1,
      created: Date.now(),
      items: await db.items.toArray(),
      movements: await db.movements.toArray(),
      suppliers: await db.suppliers.toArray(),
      barcodes: await db.barcodes.toArray(),
      book,
      settings: await db.settings.toArray(),
    };
  });
}

export async function snapshot() {
  return validateBackup(await readRecords());
}

// Keep recovery copies separate from restorable files and normal export reminders.
export async function recoveryCopy(pass: string) {
  const { seal } = await import('../services/vault');
  return seal({ format: 'MuneemJi-review-only', records: await readRecords() }, pass);
}

export async function restore(input: unknown) {
  if (inDemo) throw new Error('Demo');
  const data = validateBackup(input);
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      if (table.name !== 'settings' && (await table.count()))
        throw new Error('Occupied');
    }
    if ((await db.settings.toArray()).some((s) => s.key !== 'lang'))
      throw new Error('Occupied');
    await db.items.bulkAdd(data.items);
    await db.movements.bulkAdd(data.movements);
    await db.suppliers.bulkAdd(data.suppliers);
    await db.barcodes.bulkAdd(data.barcodes);
    await db.book.bulkAdd(data.book);
    await db.settings.bulkPut(data.settings);
  });
}

export function csv(data: Backup) {
  const groups = new Map<string, Backup['movements']>();
  for (const m of data.movements) {
    if (!groups.has(m.itemId)) groups.set(m.itemId, []);
    groups.get(m.itemId)!.push(m);
  }
  const lines = data.items
    .filter((i) => !i.archived)
    .map((i) => {
      const state = getStockState(groups.get(i.id) ?? []);
      const name = i.names.en
        .replace(/^[\s]*[=+@-]/, (s) => "'" + s)
        .replaceAll('"', '""');
      return [
        '"' + name + '"',
        state.qty ?? '',
        i.baseUnit,
        i.minQty,
        state.confidence,
      ].join(',');
    });
  return ['Product,Quantity,Unit,Minimum,Confidence', ...lines].join('\r\n');
}
