import {AppUpdate} from "../components/AppUpdate";
import {StockWatcher} from "../components/AlertCenter";
import { drain } from '../services/photoQueue';
import React from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { I18nProvider } from '../i18n';
import { Analytics } from '@vercel/analytics/react';

export const App: React.FC = () => {
  React.useEffect(() => {
    const resume = () => { void drain().catch(() => console.warn('Queue unavailable')); };
    resume();
    window.addEventListener('online',resume);
    const timer = window.setInterval(resume,15000);
    return () => {
      window.removeEventListener('online',resume);
      window.clearInterval(timer);
    };
  }, []);
  return (
    <I18nProvider>
      {import.meta.env.PROD&&<AppUpdate/>}
      <StockWatcher/>
      <React.Suspense fallback={<progress aria-label="MuneemJi" className="w-full accent-brand" />}>
        <RouterProvider router={router} />
      </React.Suspense>
      <Analytics />
    </I18nProvider>
  );
};
