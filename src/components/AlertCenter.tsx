import { useEffect } from 'react';
import { liveQuery } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, inDemo } from '../db/schema';
import { reconcileAlerts } from '../services/alerts';
import { useTranslation } from '../i18n';

export function StockWatcher() {
  const { lang } = useTranslation();
  useEffect(() => {
    if (inDemo) return;
    let first = true;
    const sub = liveQuery(() =>
      Promise.all([db.items.toArray(), db.movements.count()]),
    ).subscribe(() => {
      void reconcileAlerts(lang, !first).catch(() =>
        console.warn('Stock alerts unavailable'),
      );
      first = false;
    });
    return () => sub.unsubscribe();
  }, [lang]);
  return null;
}
export function AlertCenter() {
  const { t } = useTranslation();
  const alerts =
    useLiveQuery(() => db.alerts.orderBy('at').reverse().toArray()) ?? [];
  if (inDemo) return null;
  const unread = alerts.filter((a) => !a.read);
  return (
    <details className="bg-surface border border-line p-4 rounded-2xl">
      <summary className="font-bold">
        {t('activity.alerts')}{' '}
        <span className="rounded-full bg-yellow px-2">{unread.length}</span>
      </summary>
      {!!unread.length && (
        <button
          className="py-3 text-brand-dark"
          onClick={() =>
            db.alerts
              .where('id')
              .anyOf(unread.map((a) => a.id))
              .modify({ read: true })
          }
        >
          {t('activity.read')}
        </button>
      )}
      {!alerts.length && <p>{t('activity.none')}</p>}
      <div className="max-h-64 overflow-auto">
        {alerts.map((a) => (
          <p
            className={
              'py-2 border-t border-line ' + (!a.read ? 'font-bold' : '')
            }
            key={a.id}
          >
            {a.name} · {a.qty ? t('status.low') : t('activity.out')} ·{' '}
            {new Date(a.at).toLocaleString('en-IN')}
          </p>
        ))}
      </div>
    </details>
  );
}
