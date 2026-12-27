import type { Movement, Item, Lang } from '../db/schema';
import type { Entry } from './trade';
import { filterVoidMovements } from './stock';

export function quickTotals(rows: Movement[], from: number) {
  let revenue = 0,
    cost = 0,
    unpriced = 0,
    priced = 0;
  for (const m of filterVoidMovements(rows)) {
    if (m.at < from || m.type !== 'SALE' || m.note?.startsWith('book:'))
      continue;
    if (m.salePaise === undefined) {
      unpriced++;
      continue;
    }
    priced++;
    revenue += m.salePaise;
    cost += m.costPaise ?? NaN;
  }
  return { revenue, cost, priced, unpriced };
}
export function timeline(
  entries: Entry[],
  moves: Movement[],
  items: Item[],
  lang: Lang,
) {
  const products = new Map(items.map((i) => [i.id, i]));
  const reversed = new Set(
    moves.filter((m) => m.type === 'VOID').map((m) => m.refId),
  );
  const docs = entries.map((entry) => ({
    id: entry.id,
    at: entry.at,
    kind: String(entry.kind),
    search: [entry.party, ...entry.lines.map((l) => l.name)].join(' '),
    entry,
  }));
  const rows = moves
    .filter((m) => !m.note?.startsWith('book:'))
    .map((m) => {
      const item = products.get(m.itemId);
      const name = m.productName || item?.names[lang] || m.itemId;
      const kind =
        m.type === 'SALE'
          ? m.source === 'scan'
            ? 'barcode'
            : 'quick'
          : m.type;
      return {
        id: m.id,
        at: m.at,
        kind,
        search: [name, ...Object.values(item?.names ?? {})].join(' '),
        name,
        unit: item?.baseUnit ?? '',
        movement: m,
        reversed: reversed.has(m.id),
      };
    });
  return [...docs, ...rows].sort((a, b) => b.at - a.at);
}
