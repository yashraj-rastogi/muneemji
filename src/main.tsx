import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';

if(localStorage.getItem('mj.large')==='yes') document.documentElement.style.fontSize='115%';
// Register PWA service worker
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        console.log('MuneemJi update available');
      },
      onOfflineReady() {
        console.log('MuneemJi ready to work offline');
      },
    });
  }).catch(() => {
    // PWA registration fallback
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
