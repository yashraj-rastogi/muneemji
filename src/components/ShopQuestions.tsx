import {quickTotals} from '../domain/activity';
import { season } from '../domain/season';
import { formatQty } from '../domain/units';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { db, type Item, type Movement } from '../db/schema';
import { money, value } from '../domain/trade';
import { useTranslation } from '../i18n';

export function ShopQuestions({
  items,
  active,
}: {
  items: Item[];
  active: Movement[];
}) {
  const [festival, choose] = useState('');
  const weeks = festival ? season(active, festival) : null;
  const [query, set] = useState('');
  const { lang } = useTranslation();
  const navigate = useNavigate();
  const day = new Date().setHours(0, 0, 0, 0);
  const start = new Date(day);
  start.setDate(1);
  const book =
    useLiveQuery(
      () => db.book.where('at').aboveOrEqual(start.getTime()).toArray(),
      [start.getTime()],
    ) ?? [];
  const q = query.toLowerCase().trim();
  const result = () => {
    if (!q)
      return 'Try “Aaj kya bika?”, “missed sales”, “₹3000 mein kya mangwana hai?” or “monthly profit”.';
    if (/profit|munafa|मुनाफ|revenue|कमाई/.test(q)) {
      const bills = book.filter(
        (e) =>
          ['bill', 'refund'].includes(e.kind) &&
          (!/today|aaj|आज/.test(q) || e.at >= day),
      );
      const quick=quickTotals(active,/today|aaj|आज/.test(q)?day:start.getTime());
      const net = quick.revenue+bills.reduce(
        (n, e) => n + (e.kind === 'refund' ? -1 : 1) * e.total,
        0,
      );
      const costs = quick.cost+bills.reduce(
        (n, e) =>
          n +
          (e.kind === 'refund' ? -1 : 1) *
            e.lines.reduce(
              (s, l) => s + (l.cost === undefined ? NaN : value(l, l.cost)),
              0,
            ),
        0,
      );
      return (
        (/today|aaj|आज/.test(q) ? 'Today' : 'This month') +
        ' · Recorded revenue ' +
        money(net) +
        ' · ' +
        (Number.isFinite(costs)
          ? 'Estimated gross profit ' + money(net - costs)
          : 'Missing historical costs') +
        '. Excludes unpriced sales.'
      );
    }
    if (/mangwa|खरीद|मंगा|budget|order/.test(q)) {
      const limit = q.replaceAll(',', '').match(/\d+(?:\.\d{1,2})?/)?.[0] ?? '';
      return (
        <button
          className="underline"
          onClick={() => navigate('/lists?budget=' + limit)}
        >
          Review purchase plan {limit && '₹' + limit}
        </button>
      );
    }
    const missed = /miss|नहीं मिला|nahi mila/.test(q);
    if (!missed && !/sold|sale|bika|बिका|top|biki|बिक्री/.test(q))
      return 'Ask about sales, missed requests, purchase budget or gross profit.';
    const counts = new Map<string, number>();
    for (const m of active)
      if (m.at >= day && m.type === (missed ? 'MISSED' : 'SALE'))
        counts.set(m.itemId, (counts.get(m.itemId) ?? 0) + 1);
    const best = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return (
      'Today · ' +
      (missed ? 'missed requests' : 'sale entries') +
      ' · ' +
      (best
        .map(
          ([id, n]) =>
            (items.find((i) => i.id === id)?.names[lang] ?? 'Archived') +
            ' × ' +
            n,
        )
        .join(', ') || 'None recorded')
    );
  };
  return (
    <details className="rounded-2xl bg-surface border border-line p-4">
      <summary className="font-bold">Ask about your shop · Offline</summary>
      <input
        className="w-full my-3 rounded-xl p-3 bg-canvas"
        placeholder="Aaj kya bika?"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      <div className="text-sm" aria-live="polite">
        {result()}
      </div>
      <details className="pt-3">
        <summary>Festival demand comparison</summary>
        <label>
          Past festival date
          <input
            className="block bg-canvas p-2 my-2"
            type="date"
            value={festival}
            onChange={(e) => choose(e.target.value)}
          />
        </label>
        {festival &&
          (!weeks ? (
            <p>Choose a past date with at least two weeks of shop history.</p>
          ) : (
            <>
              <p>
                Week before the festival compared with the preceding week.
                Recorded sales only.
              </p>
              {!weeks.length && <p>No sales recorded.</p>}
              {weeks.map((row) => {
                const i = items.find((i) => i.id === row.id);
                return i ? (
                  <p key={row.id}>
                    {i.names[lang]} · {formatQty(row.last, i.baseUnit, lang)} vs{' '}
                    {formatQty(row.previous, i.baseUnit, lang)}{' '}
                    {row.change === null ? '' : '(' + row.change + '%)'}
                  </p>
                ) : null;
              })}
            </>
          ))}
      </details>
    </details>
  );
}
