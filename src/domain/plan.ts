import type { Item, Movement } from '../db/schema';
import { filterVoidMovements, remainingLots, getStockState } from './stock';
import { calculateSellRate } from './sellRate';
import type { ReorderSuggestion } from './reorder';
export function cost(item: Item, qty: number) {
  if (!item.costPricePaise) return null;
  const amount = item.costPricePaise * qty;
  return Number.isSafeInteger(amount)
    ? Math.round(amount / (item.baseUnit === 'pcs' ? 1 : 1000))
    : null;
}
export function plan(
  budget: number,
  rows: ReorderSuggestion[],
  moves: Map<string, Movement[]>,
  amounts: Record<string, number>,
  now = Date.now(),
) {
  const month = new Date(now);
  month.setMonth(month.getMonth() + 1, 1);
  const cutoff =
    month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
  const ranked = rows
    .map((s) => {
      const list = filterVoidMovements(moves.get(s.item.id) ?? []);
      const misses = list.filter(
        (m) => m.type === 'MISSED' && m.at >= now - 30 * 86400000,
      ).length;
      const daily = calculateSellRate(list, now).perDay;
      const state = getStockState(list, now);
      const expiry = remainingLots(list).some(
        (l) => l.expiry && l.expiry <= cutoff,
      );
      const amount = cost(s.item, amounts[s.item.id] ?? s.suggestedQty);
      return {
        id: s.item.id,
        amount,
        misses,
        daily,
        expiry,
        stock: state.qty,
        days: s.daysOfStockLeft ?? Infinity,
      };
    })
    .sort(
      (a, b) =>
        Number(b.stock === 0) - Number(a.stock === 0) ||
        b.misses - a.misses ||
        a.days - b.days,
    );
  const chosen = new Set<string>();
  let spend = 0;
  for (const row of ranked) {
    if (row.expiry || !row.amount || row.amount + spend > budget) continue;
    chosen.add(row.id);
    spend += row.amount;
  }
  return { chosen, spend, ranked };
}
