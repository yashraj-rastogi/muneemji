import { starterSet, convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { db, type Item, type ShopType } from './schema';

const catalogues = (['kirana', 'stationery', 'hardware'] as const).map(getCatalogueForShopType);
const originals = new Map(catalogues.flat().map(entry => [entry.id, entry]));

function untouched(item: Item) {
  const entry = originals.get(item.id);
  if (!entry || item.catalogueId !== item.id) return false;
  const original = convertCatalogueToItem(entry);
  if (item.names.en !== original.names.en || item.names.hi !== original.names.hi ||
      item.names.hinglish !== original.names.hinglish) return false;
  // Ignore lifecycle fields, but treat any merchant customization as real inventory.
  return (Object.keys({...original, ...item}) as (keyof Item)[]).every(key =>
    ['names', 'createdAt', 'archived', 'hiddenByShopType'].includes(key) ||
    JSON.stringify(item[key]) === JSON.stringify(original[key]));
}

export async function changeShopType(type: ShopType) {
  const catalogue = getCatalogueForShopType(type);
  const allowed = new Set(catalogue.map(entry => entry.id));
  const starters = type === 'general'
    ? catalogues.flatMap(entries => entries.slice(0, 5))
    : starterSet(catalogue);

  await db.transaction('rw', db.settings, db.items, db.movements, db.barcodes, async () => {
    const items = await db.items.toArray();
    const existing = new Set(items.map(item => item.id));
    const linked = new Set((await db.barcodes.toArray()).map(link => link.itemId));
    for (const item of items) {
      if (item.hiddenByShopType && allowed.has(item.id)) {
        await db.items.update(item.id, { archived: false, hiddenByShopType: false });
      } else if (!item.archived && !allowed.has(item.id) && !linked.has(item.id) &&
          untouched(item) && !(await db.movements.where('itemId').equals(item.id).first())) {
        await db.items.update(item.id, { archived: true, hiddenByShopType: true });
      }
    }
    await db.items.bulkAdd(starters.filter(entry => !existing.has(entry.id)).map(entry => convertCatalogueToItem(entry)));
    await db.settings.put({ key: 'shopType', value: type });
  });
}
