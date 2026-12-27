import { useState } from 'react';
import { remainingLines, quoteRefund } from '../domain/refunds';
import { money, type Entry } from '../domain/trade';
import { generateId } from '../lib/uuid';
import { useTranslation } from '../i18n';

export function BillReturn({ bill, history, save }: {
  bill: Entry; history: Entry[]; save: (entry: Entry) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const left = remainingLines(bill, history);
  if (!left.length) return <p>{t('book.returned')}</p>;
  const selected = left.map(l => ({ item: l.item, qty: Number(amounts[l.item] || 0) }))
    .filter(l => l.qty !== 0);
  let quote;
  try {
    quote = selected.length ? quoteRefund(bill, history, selected) : undefined;
  } catch {
    quote = undefined;
  }
  return (
    <details>
      <summary className="py-4 font-bold text-brand-dark">{t('book.return')}</summary>
      <button type="button" className="min-h-14 underline" onClick={() =>
        setAmounts(Object.fromEntries(left.map(l => [l.item, String(l.qty)])))}>
        {t('book.allLeft')}
      </button>
      {left.map(l => (
        <label key={l.item} className="block mb-3">
          {l.name} · {t('book.remaining')} {l.qty} {l.unit}
          <input className="block w-full min-h-14 rounded-xl border border-line p-3"
            inputMode="numeric" placeholder="0" value={amounts[l.item] ?? ''}
            onChange={event => {
              const raw = event.target.value;
              if (/^\d*$/.test(raw)) setAmounts({ ...amounts, [l.item]: raw });
            }} />
        </label>
      ))}
      {selected.length > 0 && !quote && <p role="alert">{t('book.checkReturn')}</p>}
      {quote && <p className="mb-3">{t('book.less')} {money(quote.discount)} · {t('book.' + bill.mode)}</p>}
      <button type="button" disabled={!quote}
        className="min-h-14 rounded-xl bg-brand text-white p-3 font-bold disabled:opacity-40"
        onClick={() => {
          if (quote && confirm(t('book.confirmReturn') + ' ' + money(quote.total)))
            void save({ ...bill, ...quote, id: generateId(), kind: 'refund', against: bill.id });
        }}>
        {t('book.recordReturn')} {quote && money(quote.total)}
      </button>
    </details>
  );
}
