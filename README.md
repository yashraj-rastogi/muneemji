# MuneemJi · किराना साथी

[**Open the app**](https://muneemji.vercel.app/) · [Watch the 60-second walkthrough](docs/media/MuneemJi.mp4) · [Engineering notes](docs/ENGINEERING.md) · [CI runs](https://github.com/yashraj-rastogi/muneemji/actions)

A phone-first stock notebook for small retailers. Record a sale with one tap, undo mistakes and check what needs restocking even when the network drops. A sale records a stock movement. The app does not take payment.

[![Demo dashboard, offline sale, stock list and supplier order](docs/media/screens.jpg)](docs/media/MuneemJi.mp4)

## Try the offline workflow

1. On the welcome screen, choose **Explore demo shop**. If you already use the app, open **More** and pick a sample category. Starting a demo replaces the previous sample shop.
2. Once the app finishes caching, open **Sale**, disconnect and tap **+** beside a product. The displayed stock falls by the default sale amount.
3. Tap **Undo** and reload offline. The previous balance returns. Open the product from **Stock** to inspect the sale and reversal.
4. Review the suggested quantities in **Reorder**. Sharing opens a WhatsApp draft for review. Return to your own shop with the yellow banner.

## Run a shop day

1. Open **Stock** and select an item. Enter cost and optional MRP per piece, kilogram or litre. Set **One-tap pricing** here, in **+ Stock** or when creating a product. For example, enter ₹12 for 250 g and 500 g per tap. Each tap deducts 500 g and records ₹24. Leaving the price blank records only stock. Changes apply to future sales. Quick sales use the original ratio and round once per sale. Bills preserve the original pricing quantity. A price entered on a bill applies only to that bill. Change future prices in Stock. Use grams, millilitres or pieces for counts and distributor pack sizes. A stock count of zero means sold out. Skipped counts stay unknown. If you previously finished setup with “Sab Kaafi Hai”, recount those products once because the old release stored assumed quantities as counts.
2. Use **Sale** for quick stock deductions. Selling and cost prices are captured when available. For a multi-item transaction, use **Bills → Bill** instead. Adding the same purchase through both screens deducts stock twice. Confirm any external cash or UPI payment yourself.
3. Choose **Credit** and a customer name to post to **Khata**. Use distinct names for different people. Record collections in Khata. **History** has downloadable receipts and partial or full bill returns. A credit return that exceeds the current outstanding balance requires reconciliation first.
4. Save a purchase order under **Orders**. Under **History**, receive all or part of it. Receiving adds inventory and supplier dues. Payments go in **Khata → Suppliers**. A WhatsApp reorder draft alone creates no stock movement or order record.
5. **Today** shows recorded bills, collections and supplier payments. Download the closing report before midnight. History includes stock movements and bills. Priced quick sales contribute to recorded revenue without assuming a payment method. Earlier unpriced sales remain unpriced. Estimated gross profit uses costs at billing time and excludes overheads.
6. Under **Reorder**, enter a purchase budget and tap **Prioritise**. The shortlist favours stockouts, missed requests and shorter cover. It skips missing costs and short-dated stock. Review the selection before sharing. **Ask about your shop** uses local keyword matching. The festival view compares two completed weeks before a date you supply.

## Receipts and returns

Open **Bills → History** and choose a bill or refund. **Print / Save as PDF** sends only that receipt to the browser print dialog. Choose a printer or Save as PDF where available. The layout fits a 72 mm content area. Check the preview and disable browser headers and footers if needed.

Under **Return items**, enter quantities in the displayed units or select all remaining items. Review the amount before confirming. The app adds the items back to stock and records a refund using the original payment mode. Settle cash or UPI separately. For credit, the refund reduces the customer's outstanding balance. The original bill stays in History.

The app allocates discounts across returns and carries rounding differences forward. Combine very small quantities if a return or the remaining balance would round to zero. Keep the latest app version on devices restoring split returns.

## Data and recovery

Shop records belong to this browser profile. There is no account, cloud replication or shared shop. Export regularly from **More → Password-protected backup**. Keep the file and password separately. Passwords cannot be recovered. Encryption covers the exported file only. Plain JSON, CSV and receipt files are readable. CSV does not restore the shop book. Restore a full backup from Welcome into an empty profile. Verify the balances before removing the original. Clearing site data removes local records and pending photos.

Use **More → Check a backup** before you switch phones. Enter the password first for an encrypted file, then select the JSON file. Check the date and record counts. This runs locally without importing anything. It cannot tell whether a file includes your latest changes. Keep the original device until you have restored the file and compared balances.

Under **More → Device storage**, request protection against automatic cleanup if your browser supports it. Review any listed photos before switching devices. Photos are excluded from both encrypted and plain backups.

Backup checks reconcile each customer and supplier separately. If local balances fail validation, keep the original device and the last working backup. The encrypted repair copy preserves the records for investigation and cannot be restored directly.

Bills with explicit pricing quantities use backup version 3. Update the receiving device before restoring. Inventory-only v1 and standard-price v2 files remain supported. Automatic stock rotation assumes the earliest expiry sells first. Check actual batches on the shelf.

## What runs on the phone

- React, TypeScript and a service worker provide the interface and cached routes. Dexie stores products, movements, barcodes and suppliers in IndexedDB.
- A physical count sets a baseline. Undo appends a reversal. New catalogue entries start with unknown quantities.
- Reorder estimates use weighted sales history, supplier lead time and pack sizes. With limited history, a minimum-stock rule applies.
- **More → Shop backup** exports JSON or a CSV count sheet. JSON includes supplier contacts. Keep it private. Restore into an empty shop from Welcome. Pending photos remain on the original device.

## What needs connectivity

Optional product auto-fill sends the entered product name to the configured provider. WhatsApp links open a draft for the merchant to review. Invoice extraction sends compressed photos to a Vercel function and a model provider. Pending jobs resume while the app is open online. Inspect suggestions before saving. Practice invoices never change stock. Live extraction depends on provider configuration. The automated browser test uses a simulated response.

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

The [browser checks](scripts/) cover offline sales and reversals, photo recovery, encrypted restore, Hindi reports, camera fallback with a synthetic barcode and service worker updates during price edits. Run them after building with Vite preview on localhost port 4173 and CHROME_BIN pointing to Chrome. The update test serves two versions locally without changing the build. A [synthetic benchmark](scripts/inventory.test.ts) groups 100,000 movements across 2,000 products. See [measurements and limitations](docs/ENGINEERING.md).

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
