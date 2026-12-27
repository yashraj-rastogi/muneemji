import { db, inDemo, type Lang } from '../db/schema';
import { getStockState } from '../domain/stock';
import { notifyLowOrOutOfStock, updateAppBadge } from './notifications';

export interface StockAlert {
  id: string;
  itemId: string;
  name: string;
  qty: number;
  at: number;
  read: boolean;
  active: boolean;
}
export async function reconcileAlerts(lang: Lang, send = true) {
  if (inDemo) return;
  const result = await db.transaction(
    'rw',
    db.items,
    db.movements,
    db.alerts,
    async () => {
      const existing = (await db.alerts.toArray()).filter((a) => a.active);
      const byId = new Map(existing.map((a) => [a.itemId, a]));
      const fresh = [];
      const groups = new Map<string, import('../db/schema').Movement[]>();
      for (const m of await db.movements.toArray()) {
        const list = groups.get(m.itemId) ?? [];
        list.push(m);
        groups.set(m.itemId, list);
      }
      let count = 0;
      for (const item of await db.items.toArray()) {
        if (item.archived) continue;
        const { qty } = getStockState(groups.get(item.id) ?? []);
        if (qty === null || qty > item.minQty) continue;
        count++;
        const last = byId.get(item.id);
        if (last && (qty === 0) === (last.qty === 0)) {
          byId.delete(item.id);
          continue;
        }
        const alert = {
          id: crypto.randomUUID(),
          itemId: item.id,
          name: item.names[lang],
          qty,
          at: Date.now(),
          read: false,
          active: true,
        };
        await db.alerts.add(alert);
        if (send && (!last || qty === 0)) fresh.push({ item, qty });
      }
      for (const stale of byId.values())
        await db.alerts.update(stale.id, { active: false, read: true });
      return { fresh, count };
    },
  );
  updateAppBadge(result.count);
  for (const { item, qty } of result.fresh)
    await notifyLowOrOutOfStock(item, qty, lang).catch(() => {});
}
