import { SalePrice } from '../components/SalePrice';
import { priceDraft, parsePrice } from '../domain/saleRate';
import {paise} from '../domain/trade';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { recordCount, recordKhatam, recordMissed } from '../db/ledger';
import { getStockState } from '../domain/stock';
import { filterVoidMovements } from '../domain/stock';
import { calculateSellRate } from '../domain/sellRate';
import { formatQty } from '../domain/units';
import { useTranslation } from '../i18n';
import { AppShell } from '../components/AppShell';
import { QuantityStepper } from '../components/QuantityStepper';
import { QtyChips } from '../components/QtyChips';
import { StatusChip, type StatusType } from '../components/StatusChip';
import { ConfidenceDot } from '../components/ConfidenceDot';
import { triggerHaptic } from '../lib/haptics';
import { ArrowLeft, Save, AlertOctagon, HelpCircle, Trash2 } from 'lucide-react';

export const ProductDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { lang, t } = useTranslation();

  const item = useLiveQuery(() => (id ? db.items.get(id) : undefined), [id]);
  const movements = useLiveQuery(
    () => (id ? db.movements.where('itemId').equals(id).sortBy('at') : []),
    [id]
  ) || [];

  const stockState = React.useMemo(() => getStockState(movements), [movements]);

  const suppliers = useLiveQuery(() => db.suppliers.toArray()) || [];
  const [currentQty, setCurrentQty] = useState<number>(0);
  const [loadedId, setLoadedId] = useState<string>();
  const [rateDraft, setRateDraft] = useState(() => priceDraft("g"));
  const [prices,changePrices]=useState(['','','']);
  const [minQty, setMinQty] = useState<number>(1000);
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [counting,setCounting] = useState(false);
  const [failed,setFailed] = useState(false);
  const [limit,setLimit] = useState(15);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setCurrentQty(stockState.qty ?? 0);
  }, [stockState.qty, id]);

  useEffect(() => {
    if (item && item.id !== loadedId) {
      setLoadedId(item.id);
      setMinQty(item.minQty);
      setRateDraft(priceDraft(item.baseUnit,item));
      changePrices([item.costPricePaise,item.mrpPaise].map(p=>p===undefined?'':String(p/100)).concat(item.packSize?String(item.packSize):''));
      setSupplierId(item.supplierId);
    }
  }, [item, loadedId]);

  if (item && (loadedId !== item.id || item.id !== id)) return null;

  if (!item) {
    return (
      <AppShell>
        <div className="text-center py-20 text-ink-muted">
          Product not found
        </div>
      </AppShell>
    );
  }

  const localizedName = item.names[lang] || item.names.hi || item.names.en;
  const rate = calculateSellRate(movements);
  const active = filterVoidMovements(movements);
  const reversed = new Set(movements.filter(m=>m.type==='VOID').map(m=>m.refId));

  let status: StatusType = 'inStock';
  if (stockState.qty === null) status='unknown';
  else if (stockState.qty === 0) status = 'out';
  else if (stockState.qty !== null && stockState.qty <= minQty) status = 'low';

  const handleUpdateStock = async () => {
    const [costPricePaise,mrpPaise]=prices.slice(0,2).map(s=>s?paise(s):undefined);
    const pricing = parsePrice(rateDraft,item.baseUnit,mrpPaise);
    if (!pricing) return alert(t("rate.invalid"));
    const packSize=prices[2]?Number(prices[2]):undefined;
    if([costPricePaise,mrpPaise,packSize].some(n=>n!==undefined&&(!Number.isSafeInteger(n)||n<=0||n>100000000)))return alert('Check prices, MRP and whole pack quantity.');
    triggerHaptic(15);
    try {
      await db.transaction('rw', db.items, db.movements, async () => {
        if (counting) {
          const latest = await db.movements.where('itemId').equals(item.id).count();
          if (latest !== movements.length) throw new Error('Changed');
          await recordCount(item.id, currentQty, 'shelfwalk');
        }
        await db.items.update(item.id, {costPricePaise,...pricing,mrpPaise,packSize,minQty,supplierId:supplierId || undefined});
      });
    } catch {
      setFailed(true);
      return;
    }
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      navigate(-1);
    }, 600);
  };

  const handleKhatam = async () => {
    triggerHaptic(20);
    await recordKhatam(item.id, 'chips');
    setCurrentQty(0);
    setCounting(false);
  };

  const handleMissed = async () => {
    triggerHaptic(12);
    await recordMissed(item.id, item.defaultSaleQty, 'chips');
  };

  const handleArchive = async () => {
    if (window.confirm('Hata dein? (Archive this item?)')) {
      await db.items.update(item.id, { archived: true });
      navigate('/stock');
    }
  };

  return (
    <AppShell
      headerTitle={t('stock.editProduct')}
      showNav={false}
      headerRightAction={
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-8.5 h-8.5 rounded-xl bg-canvas border border-line flex items-center justify-center text-ink-muted active:scale-90"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
      }
    >
      <div className="space-y-5 pb-20">
        {/* Product Identity Banner */}
        <div className="p-5 rounded-3xl bg-surface border border-line shadow-xs flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-canvas border border-line/60 flex items-center justify-center text-4xl shrink-0">
            {item.emoji || '📦'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-ink leading-tight truncate">
                {localizedName}
              </h2>
              <ConfidenceDot confidence={stockState.confidence} />
            </div>
            <p className="text-xs text-ink-muted mt-0.5 truncate">
              {item.names.en} • {item.category.replace('_', ' ')}
            </p>
            <div className="mt-2">
              <StatusChip status={status} />
            </div>
          </div>
        </div>

        {/* Current Stock Section */}
        <div className="p-5 rounded-3xl bg-surface border border-line space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
              {t('prompt.currentStock')}
            </span>
            <span className="text-xs font-semibold text-brand-dark">
              {formatQty(counting ? currentQty : stockState.qty, item.baseUnit, lang)}
            </span>
          </div>

          <label className="flex min-h-14 items-center gap-2">
            <input type="checkbox" checked={counting} onChange={e=>setCounting(e.target.checked)}/>
            {t('stock.countNow')}
          </label>
          {counting && stockState.qty!==null && <p>{t('stock.delta')} {currentQty-stockState.qty} {item.baseUnit}</p>}
          {failed && <p role="alert">{t('stock.conflict')}</p>}
          <QuantityStepper
            qty={currentQty}
            baseUnit={item.baseUnit}
            onChange={qty=>{setCurrentQty(qty);setCounting(true);}}
          />

          <QtyChips
            chips={item.chips}
            baseUnit={item.baseUnit}
            selectedQty={currentQty}
            onSelect={qty=>{setCurrentQty(qty);setCounting(true);}}
          />
        </div>

        {/* Minimum Stock Alert Threshold */}
        <div className="p-5 rounded-3xl bg-surface border border-line space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
              {t('prompt.minStock')}
            </span>
            <span className="text-xs font-semibold text-warning">
              {formatQty(minQty, item.baseUnit, lang)}
            </span>
          </div>

          <QuantityStepper
            qty={minQty}
            baseUnit={item.baseUnit}
            onChange={setMinQty}
          />

          <QtyChips
            chips={item.chips}
            baseUnit={item.baseUnit}
            selectedQty={minQty}
            onSelect={setMinQty}
          />
        </div>

        <section className="p-4 rounded-3xl bg-surface border border-line space-y-3">
          <SalePrice draft={rateDraft} change={setRateDraft} unit={item.baseUnit} mrp={prices[1]?paise(prices[1]):undefined} />
          <h3 className="font-bold">Prices per {item.baseUnit==='pcs'?'piece':item.baseUnit==='g'?'kg':'litre'} · ₹</h3>
          <div className="grid grid-cols-2 gap-2">
            {['Cost','MRP','Pack size ('+item.baseUnit+')'].map((label,index)=><label key={label}>{label}
              <input type="number" min="0" step={index===2?'1':'0.01'} className="w-full p-2 rounded-xl bg-canvas" value={prices[index]} onChange={e=>changePrices(prices.map((p,i)=>i===index?e.target.value:p))}/>
            </label>)}
          </div>
        </section>
        {/* Assigned Supplier */}
        <div className="p-5 rounded-3xl bg-surface border border-line space-y-2 shadow-xs">
          <label
            htmlFor="supplierSelect"
            className="block text-xs font-bold text-ink-muted uppercase tracking-wider"
          >
            Assigned Supplier (सप्लायर)
          </label>
          <select
            id="supplierSelect"
            value={supplierId || ''}
            onChange={(e) => setSupplierId(e.target.value || undefined)}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-semibold text-ink focus:outline-none focus:border-brand"
          >
            <option value="">No supplier assigned (General)</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.whatsapp || 'No WhatsApp'})
              </option>
            ))}
          </select>
        </div>

        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h3 className="font-bold">{t('stock.history')}</h3>
          {rate.perDay>0 && stockState.qty!==null && <p>{t('stock.days',{days:Math.floor(stockState.qty/rate.perDay)})}</p>}
          {active.some(m=>m.batch?.expiry) && <p>{t('stock.inspect')}</p>}
          {movements.slice(-limit).reverse().map(m=><div key={m.id} className="flex justify-between border-t border-line pt-2 text-sm">
            <div className={reversed.has(m.id)?'line-through':''}>
              {t('stock.'+m.type)} {m.batch?.expiry}
              <div className="text-xs text-ink-muted">{new Date(m.at).toLocaleString()}</div>
            </div>
            {m.type!=='VOID' && <strong>{(m.type==='SALE'||m.type==='RETURN_OUT')?'−':m.type==='STOCK_IN'?'+':''}{formatQty(m.qty,item.baseUnit,lang)}</strong>}
          </div>)}
          {movements.length>limit && <button className="min-h-14" onClick={()=>setLimit(limit+25)}>{t('stock.more')}</button>}
        </section>

        {/* Quick Stock Actions */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={handleKhatam}
            className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border border-danger/40 text-danger hover:bg-danger/5 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
          >
            <AlertOctagon className="w-4 h-4" />
            <span>{t('action.markFinished')}</span>
          </button>

          <button
            type="button"
            onClick={handleMissed}
            className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border border-warning/40 text-warning hover:bg-warning/5 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
          >
            <HelpCircle className="w-4 h-4" />
            <span>{t('action.missed')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleArchive}
          className="w-full text-center text-xs text-danger/80 hover:text-danger py-2 flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Hata do (Archive product)</span>
        </button>
      </div>

      {/* Pinned Bottom Primary Button (56px target) */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-surface/98 backdrop-blur-lg border-t border-line p-4 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-lg">
        <div className="max-w-md mx-auto">
          <button
            type="button"
            onClick={handleUpdateStock}
            className={`w-full min-h-[56px] py-3.5 px-6 rounded-2xl font-bold text-base shadow-md flex items-center justify-center gap-2 active:scale-98 transition-all ${
              isSaved
                ? 'bg-success text-white'
                : 'bg-brand hover:bg-brand-dark text-white'
            }`}
          >
            <Save className="w-5 h-5" />
            <span>{isSaved ? 'Saved on this device!' : t('action.updateStock')}</span>
          </button>
        </div>
      </div>
    </AppShell>
  );
};
