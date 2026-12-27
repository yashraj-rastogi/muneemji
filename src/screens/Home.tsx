import {AlertCenter} from "../components/AlertCenter";
import {ShopQuestions} from "../components/ShopQuestions";
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { ShopMark } from '../components/ShopMark';
import { getStockState, remainingLots, filterVoidMovements } from '../domain/stock';
import { isLow, isNotMoving } from '../domain/lists';
import { useTranslation } from '../i18n';
import { AppShell } from '../components/AppShell';
import { ActionCard } from '../components/ActionCard';
import { getSetting } from '../db/repos';
import {
  ShoppingBag,
  Package,
  Sparkles,
  ScanBarcode, Camera,


  PlusCircle,
} from 'lucide-react';
import { updateAppBadge } from '../services/notifications';

export const Home: React.FC = () => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation();
  const [shopName, setShopName] = useState<string>('');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [dismissedInstall, setDismissedInstall] = useState(false);

  // Check onboarding and request durable storage on mount
  useEffect(() => {
    // Request durable storage (FR-1.17)
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => { });
    }

    const installHandler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', installHandler);

    getSetting<boolean>('onboardingDone', false).then((done) => {
      if (!done) {
        // If not onboarded and no items exist, navigate to welcome
        db.items.count().then((count) => {
          if (count === 0) {
            navigate('/welcome');
          }
        });
      }
    });

    getSetting<string>('shopName', '').then((name) => {
      if (name) setShopName(name);
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', installHandler);
    };
  }, [navigate]);

  // Reactive Dexie query for items and movements
  const items = useLiveQuery(() => db.items.filter((i) => !i.archived).toArray()) || [];
  const movements = useLiveQuery(() => db.movements.toArray()) || [];

  // Group movements by itemId
  const movementsByItem = React.useMemo(() => {
    const map = new Map<string, typeof movements>();
    for (const m of movements) {
      const list = map.get(m.itemId) || [];
      list.push(m);
      map.set(m.itemId, list);
    }
    return map;
  }, [movements]);

  // Compute live stock states and list counts
  const { lowStockCount, noMovementCount } = React.useMemo(() => {
    const now = Date.now();
    let lowCount = 0;
    let deadCount = 0;

    for (const item of items) {
      const itemMoves = movementsByItem.get(item.id) || [];
      const state = getStockState(itemMoves, now);

      if (isLow(item, state)) {
        lowCount++;
      }
      if (isNotMoving(item, state, itemMoves, now)) {
        deadCount++;
      }
    }

    return { lowStockCount: lowCount, noMovementCount: deadCount };
  }, [items, movementsByItem]);

  const jobs = useLiveQuery(()=>db.photoQueue.count()) ?? 0;
  const today = new Date();
  today.setHours(0,0,0,0);
  const active = filterVoidMovements(movements);
  const sold = active.filter(m=>m.type==='SALE' && m.at>=today.getTime()).length;
  const soon = new Date(today.getFullYear(),today.getMonth()+1,1);
  const cutoff = soon.getFullYear()+'-'+String(soon.getMonth()+1).padStart(2,'0');
  const expiring = items.filter(i=>getStockState(movementsByItem.get(i.id)??[]).qty &&
    remainingLots(movementsByItem.get(i.id)??[]).some(m=>m.expiry && m.expiry<=cutoff));
  // Sync PWA App Badge with running-low item count
  useEffect(() => {
    updateAppBadge(lowStockCount);
  }, [lowStockCount]);

  return (
    <AppShell headerSubtitle={shopName || t('app.subtitle')}>
      <div className="space-y-5">
        <button className="rounded-2xl bg-brand text-white font-bold p-3 w-full" onClick={()=>navigate("/book")}>{t('book.open')}</button>
        <section className="mj-hero">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold">{shopName || t('app.subtitle')}</p>
              <h2 className="text-3xl font-bold leading-tight">{t('home.greeting')}</h2>
            </div>
            <div className="w-17 rotate-6 shrink-0"><ShopMark /></div>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[[sold,t('home.today'),'/sale'],[lowStockCount,t('status.low'),'/lists?tab=low'],
              [noMovementCount,t('status.noMovement'),'/lists?tab=noMovement']].map(([count,label,url])=>
              <button key={url} onClick={()=>navigate(String(url))}>
                <strong className="block text-2xl">{count}</strong>{label}
              </button>)}
          </div>
        </section>

        {/* PWA Install Banner */}
        {installPrompt && !dismissedInstall && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-brand-soft to-surface border border-brand/30 flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl shrink-0">📲</span>
              <div className="truncate">
                <h4 className="text-xs font-bold text-ink truncate leading-tight">Install MuneemJi</h4>
                <p className="text-[10px] text-ink-muted truncate">Works offline on home screen</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  if (installPrompt) {
                    installPrompt.prompt();
                    const { outcome } = await installPrompt.userChoice;
                    if (outcome === 'accepted') setInstallPrompt(null);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-brand text-white font-bold text-xs active:scale-95 shadow-xs"
              >
                Install
              </button>
              <button
                type="button"
                onClick={() => setDismissedInstall(true)}
                className="w-7 h-7 rounded-lg text-ink-muted hover:text-ink flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        <AlertCenter/>
        <ShopQuestions items={items} active={active}/>
        {expiring.map(item=><button className="w-full text-left min-h-14 rounded-xl bg-yellow px-3 font-bold" key={item.id}
          onClick={()=>navigate('/stock/'+item.id)}>{t('home.expiry')} · {item.names[lang]}</button>)}
        <h2 className="text-lg font-bold">{t('home.prompt')}</h2>
        {/* Hero Core Action Cards */}
        <div className="space-y-3 -mt-3">

          <ActionCard
            title={t('home.recordSale')}
            subtitle={t('home.recordSale.sub')}
            icon={<ShoppingBag className="w-6 h-6 stroke-[2.25]" />}
            onClick={() => navigate('/sale')}
            variant="green"
          />

          {/* 2. Manage Stock */}
          <ActionCard
            title={t('home.manageStock')}
            subtitle={t('home.manageStock.sub')}
            icon={<Package className="w-6 h-6 stroke-[2.25]" />}
            onClick={() => navigate('/stock')}
            variant="blue"
          />

          {/* 3. What Should I Reorder? */}
          <ActionCard
            title={t('home.reorder')}
            subtitle={t('home.reorder.sub')}
            icon={<Sparkles className="w-6 h-6 stroke-[2.25]" />}
            onClick={() => navigate('/lists')}
            variant="lilac"

          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button className="mj-tool bg-[#ffb1d0]" onClick={()=>navigate('/snap')}><Camera/>{t('home.receipts')}{jobs ? ' ('+jobs+')':''}</button>
          <button className="mj-tool bg-white" onClick={()=>navigate('/scan')}><ScanBarcode/>{t('home.scan')}</button>
        </div>
        {/* Empty state prompt if 0 items */}
        {items.length === 0 && (
          <div className="p-6 rounded-3xl bg-surface border border-dashed border-brand/40 text-center space-y-3">
            <PlusCircle className="w-10 h-10 text-brand mx-auto" />
            <h4 className="text-base font-bold text-ink">
              {t('empty.firstProduct')}
            </h4>
            <p className="text-xs text-ink-muted">
              Run the setup to pick common kirana products or add your custom items.
            </p>
            <button
              type="button"
              onClick={() => navigate('/welcome')}
              className="min-h-[48px] px-6 py-2 rounded-xl bg-brand text-white font-bold text-sm shadow-sm active:scale-95"
            >
              Start Quick Setup
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
};
