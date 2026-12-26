import type { Movement } from '../db/schema';
// The caller supplies effective (non-voided) entries. Compare like-for-like
// product quantities across two completed weeks before a chosen festival.
export function season(active: Movement[], when: string, now = Date.now()) {
  const end = new Date(when + 'T00:00:00');
  const start = new Date(end);
  start.setDate(start.getDate() - 7);
  const prior = new Date(start);
  prior.setDate(prior.getDate() - 7);
  if (
    !Number.isFinite(+end) ||
    +end > now ||
    !active.some((m) => m.at <= +prior)
  )
    return null;
  const totals = new Map<string, { last: number; previous: number }>();
  for (const m of active) {
    if (m.type !== 'SALE' || m.at < +prior || m.at >= +end) continue;
    const entry = totals.get(m.itemId) ?? { last: 0, previous: 0 };
    if (m.at >= +start) entry.last += m.qty;
    else entry.previous += m.qty;
    totals.set(m.itemId, entry);
  }
  return [...totals]
    .map(([id, { last, previous }]) => ({
      id,
      last,
      previous,
      change: previous ? Math.round(100 * (last / previous - 1)) : null,
    }))
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity))
    .slice(0, 10);
}
