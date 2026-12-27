import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTranslation } from '../i18n';
import { useEffect } from 'react';

export function AppUpdate() {
  const { t } = useTranslation();
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const check = () => {
      if (navigator.onLine && !document.hidden)
        void navigator.serviceWorker
          .getRegistration()
          .then((r) => r?.update())
          .catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, []);
  if (!ready) return null;
  return (
    <aside
      role="status"
      className="sticky top-0 z-[100] bg-yellow p-3 flex items-center gap-2 justify-center text-sm"
    >
      {t('activity.update')}
      <button
        className="bg-brand text-white p-2 rounded-xl"
        onClick={() => updateServiceWorker(true)}
      >
        {t('activity.reload')}
      </button>
    </aside>
  );
}
