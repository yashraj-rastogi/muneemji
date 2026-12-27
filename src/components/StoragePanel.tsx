import { useEffect, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { useTranslation } from '../i18n';

type Status = 'checking' | 'standard' | 'protected' | 'unsupported' | 'denied' | 'error';

export function StoragePanel() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>('checking');
  const [usage, setUsage] = useState<number>();
  const photos = useLiveQuery(() => db.photoQueue.count());
  const storage = navigator.storage;

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const saved = await storage?.persisted?.();
        if (active) setStatus(saved ? 'protected' : typeof storage?.persist === 'function' ? 'standard' : 'unsupported');
      } catch {
        if (active) setStatus('error');
      }
    }
    async function estimate() {
      try {
        const result = await storage?.estimate?.();
        if (active) setUsage(result?.usage);
      } catch {
        // Usage estimates and persistence permissions are independent.
      }
    }
    void check();
    void estimate();
    return () => { active = false; };
  }, [storage]);

  async function protect() {
    setStatus('checking');
    try {
      setStatus(await storage.persist() ? 'protected' : 'denied');
    } catch {
      setStatus('error');
    }
  }

  return (
    <section className="p-4 rounded-3xl bg-surface border border-line space-y-3 text-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <HardDrive size={18} aria-hidden />{t('storage.title')}
      </h2>
      {usage !== undefined && <p>{t('storage.used', { kb: Math.ceil(usage / 1024) })}</p>}
      <p role="status">{t('storage.' + status)}</p>
      {typeof storage?.persist === 'function' && status !== 'protected' && status !== 'checking' && (
        <button type="button" className="min-h-14 w-full rounded-xl bg-brand text-white font-bold" onClick={protect}>
          {t('storage.request')}
        </button>
      )}
      <p>{t('storage.backup')}</p>
      {!!photos && (
        <Link to="/snap" className="flex items-center min-h-14 font-bold text-brand-dark underline">
          {t('storage.photos', { count: photos })}
        </Link>
      )}
    </section>
  );
}
