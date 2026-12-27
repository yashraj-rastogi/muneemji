import type { BaseUnit } from '../db/schema';
import { parsePrice, saleAmount, type PriceDraft } from '../domain/saleRate';
import { money } from '../domain/trade';
import { formatQty } from '../domain/units';
import { useTranslation } from '../i18n';

export function SalePrice({ draft, change, unit, mrp }: {
  draft: PriceDraft; change: (value: PriceDraft) => void; unit: BaseUnit; mrp?: number;
}) {
  const { t, lang } = useTranslation();
  const parsed = parsePrice(draft, unit, mrp);
  return (
    <fieldset className="rounded-2xl border border-line bg-surface p-3 space-y-2 text-sm">
      <legend className="font-bold px-1">{t('rate.heading')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['price', 'quantity', 'tap'] as const).map(key => (
          <label key={key} className={key === 'tap' ? 'col-span-2' : ''}>
            {t('rate.' + key, { unit })}
            <input className="w-full min-h-14 bg-canvas rounded-xl p-3 mt-1" type="text"
              inputMode={key === 'price' ? 'decimal' : 'numeric'}
              value={draft[key]} onChange={e => change({ ...draft, [key]: e.target.value })} />
          </label>
        ))}
      </div>
      <p aria-live="polite" className={parsed ? 'text-brand-dark font-semibold' : 'text-danger'}>
        {!parsed ? t('rate.invalid') : parsed.saleRate ?
          t('rate.preview', { qty: formatQty(parsed.defaultSaleQty, unit, lang),
            price: money(saleAmount(parsed.saleRate, parsed.defaultSaleQty)) }) : t('rate.optional')}
      </p>
    </fieldset>
  );
}
