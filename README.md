# MuneemJi · किराना साथी

[**Open the app**](https://muneemji.vercel.app/) · [Watch the 60-second walkthrough](docs/media/MuneemJi.mp4) · [Engineering notes](docs/ENGINEERING.md) · [CI runs](https://github.com/yashraj-rastogi/muneemji/actions)

A phone-first stock notebook for small retailers. Record a sale with one tap, undo mistakes and check what needs restocking even when the network drops. A sale records a stock movement. The app does not take payment.

[![Demo dashboard, offline sale, stock list and supplier order](docs/media/screens.jpg)](docs/media/MuneemJi.mp4)

## Try the offline workflow

1. On the welcome screen, choose **Explore demo shop**. If you already use the app, open **More** and pick a sample category. Starting a demo replaces the previous sample shop.
2. Once the app finishes caching, open **Sale**, disconnect and tap **+** beside a product. The displayed stock falls by the default sale amount.
3. Tap **Undo** and reload offline. The previous balance returns. Open the product from **Stock** to inspect the sale and reversal.
4. Review the suggested quantities in **Reorder**. Sharing opens a WhatsApp draft for review. Return to your own shop with the yellow banner.

## What runs on the phone

- React, TypeScript and a service worker provide the interface and cached routes. Dexie stores products, movements, barcodes and suppliers in IndexedDB.
- A physical count sets a baseline. Undo appends a reversal. New catalogue entries start with unknown quantities.
- Reorder estimates use weighted sales history, supplier lead time and pack sizes. With limited history, a minimum-stock rule applies.
- **More → Shop backup** exports JSON or a CSV count sheet. JSON includes supplier contacts. Keep it private. Restore into an empty shop from Welcome. Pending photos remain on the original device.

## What needs connectivity

Invoice extraction sends compressed photos to a Vercel function and a model provider. Pending jobs resume while the app is open online. Inspect suggestions before saving. Practice invoices never change stock. Live extraction depends on provider configuration. The automated browser test uses a simulated response.

## Run locally

Use Node 24 and npm. No keys are required for the local inventory or sample invoice.

```sh
git clone https://github.com/yashraj-rastogi/muneemji.git
cd muneemji
npm ci
npm test
npm run build
npm run preview -- --host localhost --port 4173
```

Open [the local preview](http://localhost:4173). Use the production preview for offline testing. The development server uses separate API helpers. Keep provider credentials server-side and outside version control.

## Test evidence

The [browser check](scripts/shop_smoke.py) exercises offline sale, undo, photo recovery and restore in a second browser profile. A [synthetic benchmark](scripts/inventory.test.ts) groups 100,000 movements across 2,000 products. See [measurements and limitations](docs/ENGINEERING.md).

Originally built for GDG on Campus SRMCEM × MLH Hackfest, Track 1, The Kirana Problem.

## 📜 Credits & Attributions

In accordance with hackathon guidelines, all external libraries, icons, fonts, and frameworks used in MuneemJi are gratefully acknowledged:

- **Playwright** — Microsoft browser testing tools
- **FFmpeg** — silent walkthrough assembly
- **Fontsource** — Fredoka, Plus Jakarta Sans and Noto Sans Devanagari variable fonts (SIL OFL)
- **fake-indexeddb** — IndexedDB implementation for database regression tests
- **React & React DOM** — Meta Open Source (MIT)
- **Vite & @vitejs/plugin-react** — Evan You & Vite contributors (MIT)
- **Tailwind CSS & @tailwindcss/vite** — Tailwind Labs (MIT)
- **Dexie.js & dexie-react-hooks** — David Fahlander (Apache-2.0)
- **Fuse.js** — Kiro Risk (Apache-2.0)
- **Lucide Icons** — Lucide Contributors (ISC)
- **Zod** — Colin McDonnell (MIT)
- **@zxing/library** — ZXing Authors (Apache-2.0)
- **Google Gemma 4 & Gemini API** — Google DeepMind (Custom/Terms)
- **Vite Plugin PWA** — Anthony Fu & vite-pwa team (MIT)
- **Vitest** — Vitest team (MIT)

---

## 📄 License

Licensed under the [Apache License, Version 2.0](LICENSE).
