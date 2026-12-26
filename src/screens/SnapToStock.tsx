import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { enqueue, processJob, drain } from '../services/photoQueue';
import { db, type PhotoJob, type ShopType } from '../db/schema';
import { approved, commitInvoice } from '../db/invoice';
import { getSetting } from '../db/repos';
import { type ExtractedBillItem } from '../services/gemmaClient';
import { matchBillItemsToInventory, type MatchedBillRow } from '../domain/billMatching';

import { useTranslation } from '../i18n';
import { AppShell } from '../components/AppShell';
import { triggerHaptic, triggerSuccessHaptic } from '../lib/haptics';
import {
  Camera,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Sparkles,
  ArrowLeft,
  RefreshCw,
  Plus,
} from 'lucide-react';

type SnapState = 'capture' | 'loading' | 'review' | 'error';

export const SnapToStock: React.FC = () => {
  const navigate = useNavigate();
  const { lang, t } = useTranslation();
  const key = useRef('');
  const saving = useRef(false);
  const [practice, setPractice] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const inventory = useLiveQuery(() => db.items.filter((i) => !i.archived).toArray()) || [];

  const [snapState, setSnapState] = useState<SnapState>('capture');
  const [loadingMessage, setLoadingMessage] = useState('Reading document with Gemma 4...');
  const [errorMessage, setErrorMessage] = useState('');
  const [extractedRows, setExtractedRows] = useState<MatchedBillRow[]>([]);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const jobs = useLiveQuery(() => db.photoQueue.orderBy('createdAt').toArray()) ?? [];
  React.useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);
  const review = (job: PhotoJob) => {
    key.current = job.id;
    setPractice(false);
    setPhotoPreview(job.blob ? URL.createObjectURL(job.blob) : null);
    setExtractedRows(matchBillItemsToInventory(JSON.parse(job.resultJson!), inventory));
    setSnapState('review');
  };

  const handleCaptureClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    triggerHaptic(15);
    setPractice(false);
    e.target.value = '';
    setSnapState('loading');
    setLoadingMessage(t('q.processing'));
    try {
      const id = await enqueue(file,lang,await getSetting<ShopType>('shopType','kirana'));
      if (!id) {
        setErrorMessage(t('bill.duplicate'));
        setSnapState('error');
        return;
      }
      if (navigator.onLine) await processJob(id);
      const job = await db.photoQueue.get(id);
      if (job?.status === 'done') review(job);
      else setSnapState('capture');
    } catch {
      setErrorMessage(t('q.error'));
      setSnapState('error');
    }
  };

  // Demo Fallback Test Bill (for quick testing even without live photos)
  const handleLoadSampleBill = () => {
    triggerHaptic(15);
    setSnapState('loading');
    setPractice(true);
    setPhotoPreview(null);
    setLoadingMessage('Loading sample distributor invoice...');

    setTimeout(() => {
      const sampleItems: ExtractedBillItem[] = [
        { raw_text: 'Sugar 50kg bag', name_guess: 'Sugar', quantity: 50, unit: 'kg', confidence: 0.95 },
        { raw_text: 'Atta Sharbati 10kg x 5', name_guess: 'Atta Sharbati', quantity: 50, unit: 'kg', confidence: 0.92 },
        { raw_text: 'Fortune Refined 1L x 15', name_guess: 'Refined Oil Fortune', quantity: 15, unit: 'l', confidence: 0.88 },
        { raw_text: 'Maggi noodles 24pcs', name_guess: 'Maggi', quantity: 24, unit: 'pcs', confidence: 0.94 },
        { raw_text: 'Parle-G 1 box', name_guess: 'Parle-G', quantity: 1, unit: 'box', confidence: 0.75 },
        { raw_text: 'New Spices Mix ?', name_guess: 'Spices Mix', quantity: 5, unit: 'packet', confidence: 0.52 },
      ];

      const matched = matchBillItemsToInventory(sampleItems, inventory);
      setExtractedRows(matched);
      setSnapState('review');
      triggerSuccessHaptic();
    }, 900);
  };

  const editRow = (id: string, changes: Partial<MatchedBillRow>) => {
    setExtractedRows(rows => rows.map(row => row.id === id
      ? { ...row, needsReview: true, isConfirmed: false, reviewReason: undefined, ...changes }
      : row));
  };

  const confirmedCount = extractedRows.filter(approved).length;
  const blocked = !practice && (!confirmedCount || confirmedCount !== extractedRows.length);
  const handleConfirmAll = async () => {
    if (practice) { setSnapState('capture'); return; }
    if (saving.current || blocked) return;
    saving.current = true;
    try {
      if (!await commitInvoice(key.current, extractedRows)) {
        setErrorMessage(t('bill.duplicate'));
        setSnapState('error');
        return;
      }
      triggerSuccessHaptic();
      navigate('/stock');
    } catch {
      setErrorMessage(t('bill.failed'));
      setSnapState('error');
    } finally {
      saving.current = false;
    }
  };

  return (
    <AppShell
      headerTitle={t('snap.title')}
      showNav={false}
      headerRightAction={
        snapState === 'review' ? (
          <button
            type="button"
            onClick={handleConfirmAll}
            disabled={blocked}
            className="px-3 py-1.5 rounded-xl bg-brand text-white font-bold text-xs flex items-center gap-1 active:scale-95 shadow-xs"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{practice ? t('bill.done') : `Confirm (${confirmedCount})`}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/stock')}
            className="w-8.5 h-8.5 rounded-xl bg-canvas border border-line flex items-center justify-center text-ink-muted active:scale-90"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )
      }
    >
      <div className="space-y-4 pb-24">
        {/* State 1: Capture */}
        {snapState === 'capture' && (
          <div className="space-y-5 pt-2">
            <p className="text-sm">{t('q.info')}</p>
            {jobs.map(job => (
              <div key={job.id} className="rounded-xl bg-surface p-3">
                <time className="text-sm">{new Date(job.createdAt).toLocaleString()}</time>
                <div className="flex justify-between gap-2">
                  <button className="min-h-14 font-bold text-brand-dark" disabled={!job.blob || !['done','failed'].includes(job.status)}
                    onClick={async () => {
                      if (job.status === 'done') return review(job);
                      await db.photoQueue.update(job.id,{status:'queued',attempts:0,nextAt:0});
                      await drain();
                    }}>{t(job.blob ? 'q.'+job.status : 'q.missing')}</button>
                  <button className="min-h-14 text-danger" onClick={() => db.photoQueue.delete(job.id)}>{t('q.remove')}</button>
                </div>
              </div>
            ))}
            <div className="p-5 rounded-3xl bg-[#ffe1ee] border border-line text-center space-y-4 shadow-xs">
              <div className="w-20 h-20 rounded-3xl bg-surface border border-brand/20 flex items-center justify-center text-4xl mx-auto shadow-xs">
                📸
              </div>

              <div>
                <h2 className="text-xl font-bold text-ink leading-tight">
                  {t('snap.title')}
                </h2>
                <p className="text-xs text-ink-muted mt-1.5 leading-relaxed max-w-xs mx-auto">
                  {t('snap.help')}
                </p>
              </div>

              <input ref={gallery} type="file" accept="image/*" onChange={handleFileChange} className="hidden"/>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="grid grid-cols-1 gap-2.5 pt-2 max-w-xs mx-auto">
                <button
                  type="button"
                  onClick={handleCaptureClick}
                  className="min-h-[56px] px-6 rounded-2xl bg-brand hover:bg-brand-dark text-white font-bold text-base shadow-md flex items-center justify-center gap-2 active:scale-98 transition-all"
                >
                  <Camera className="w-5 h-5 stroke-[2.5]" />
                  <span>{t('snap.camera')}</span>
                </button>

                <button
                  type="button"
                  onClick={()=>gallery.current?.click()}
                  className="min-h-[56px] px-4 rounded-xl border border-line bg-surface hover:bg-line/20 text-ink font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <Upload className="w-4 h-4 text-ink-muted" />
                  <span>{t('snap.choose')}</span>
                </button>
              </div>
            </div>

            {/* Judging & Demo shortcut */}
            <div className="p-4 rounded-2xl bg-surface border border-dashed border-lilac/60 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-lilac" />
                  <span>{t('snap.sample')}</span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  {t('bill.sample')}
                </div>
              </div>

              <button
                type="button"
                onClick={handleLoadSampleBill}
                className="px-3 py-2 rounded-xl bg-lilac text-white font-bold text-xs shrink-0 active:scale-95 shadow-xs"
              >
                {t('snap.load')}
              </button>
            </div>
          </div>
        )}

        {/* State 2: Loading / Reading */}
        {snapState === 'loading' && (
          <div className="p-8 rounded-3xl bg-surface border border-line text-center space-y-4 my-8">
            <div className="w-14 h-14 rounded-full border-4 border-brand border-t-transparent animate-spin mx-auto" />
            <h3 className="text-base font-bold text-ink">
              {loadingMessage}
            </h3>
            <p className="text-xs text-ink-muted max-w-xs mx-auto">
              Extracting product names, units, and quantities with zero hallucinations. Everything requires your confirmation before saving.
            </p>
          </div>
        )}

        {/* State 3: Error */}
        {snapState === 'error' && (
          <div className="p-6 rounded-3xl bg-surface border border-danger/30 text-center space-y-4 my-8">
            <AlertTriangle className="w-12 h-12 text-danger mx-auto" />
            <h3 className="text-base font-bold text-ink">
              Could not read photo
            </h3>
            <p className="text-xs text-ink-muted max-w-xs mx-auto">
              {errorMessage}
            </p>
            <div className="flex flex-col gap-2 pt-2 max-w-xs mx-auto">
              <button
                type="button"
                onClick={() => setSnapState('capture')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-brand text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Again / दूसरी फोटो लें</span>
              </button>

              <button
                type="button"
                onClick={handleLoadSampleBill}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-line bg-canvas hover:bg-line/20 text-ink font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95"
              >
                <span>📄 Test Sample Bill (डेमो बिल देखें)</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/stock/new')}
                className="w-full py-2 text-ink-muted hover:text-ink font-semibold text-xs"
              >
                Add Manually / हाथ से जोड़ें →
              </button>
            </div>
          </div>
        )}

        {/* State 4: Review Extracted Lines */}
        {snapState === 'review' && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="text-base font-bold text-ink leading-tight">
                  {t('snap.review')} ({extractedRows.length})
                </h3>
                <p className="text-xs text-ink-muted">
                  {t(practice ? 'bill.sample' : 'bill.check')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSnapState('capture')}
                className="text-xs font-semibold text-brand-dark flex items-center gap-1"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Retake</span>
              </button>
            </div>

            {/* Photo preview banner if captured */}
            {photoPreview && (
              <div className="relative rounded-2xl overflow-hidden max-h-36 border border-line bg-canvas">
                <img
                  src={photoPreview}
                  alt="Captured Bill Preview"
                  className="w-full h-full object-cover opacity-90"
                />
                <span className="absolute bottom-2 left-2 text-[10px] bg-ink/70 text-white px-2 py-0.5 rounded-md backdrop-blur-xs">
                  Original Photo
                </span>
              </div>
            )}

            <div className="space-y-2.5">
              {extractedRows.map((row) => {
                const itemName = row.matchedItem
                  ? row.matchedItem.names[lang] || row.matchedItem.names.hi || row.matchedItem.names.en
                  : row.nameGuess;

                return (
                  <div
                    key={row.id}
                    className={`p-3.5 rounded-3xl border shadow-xs space-y-2.5 transition-all ${
                      row.needsReview
                        ? 'bg-[#FFFDF7] border-[#FFE0B2] ring-2 ring-warning/30'
                        : 'bg-surface border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-canvas border border-line/40 flex items-center justify-center text-xl shrink-0">
                          {row.matchedItem?.emoji || '📦'}
                        </span>
                        <div className="truncate">
                          <h4 className="text-sm font-bold text-ink truncate leading-tight">
                            {itemName}
                          </h4>
                          <div className="text-[11px] text-ink-muted truncate">
                            Read as: "{row.rawText}"
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExtractedRows(rows => rows.filter(r => r.id !== row.id))}
                        aria-label="Remove row"
                        className="w-8 h-8 rounded-lg bg-canvas text-ink-muted hover:text-danger flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Amber Warning Notice if uncertain */}
                    {row.needsReview && (
                      <div className="p-2 rounded-xl bg-[#FFF5E5] text-[#8A5000] text-xs font-medium flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{row.reviewReason || 'Check item and quantity'}</span>
                      </div>
                    )}

                    <select aria-label={t('bill.product')} className="min-h-14 w-full rounded-xl border border-line px-2"
                      value={row.matchedItem?.id ?? ''}
                      onChange={e => editRow(row.id, {
                        matchedItem: inventory.find(item => item.id === e.target.value) ?? null,
                        convertedBaseQty: null,
                      })}>
                      <option value="">{t('bill.product')}</option>
                      {inventory.map(item => <option key={item.id} value={item.id}>{item.names[lang]} ({item.baseUnit})</option>)}
                    </select>
                    {row.needsReview && row.matchedItem && (
                      <button type="button" className="min-h-14 w-full rounded-xl bg-brand-soft disabled:opacity-40"
                        disabled={!Number.isSafeInteger(row.convertedBaseQty) || (row.convertedBaseQty ?? 0) < 1}
                        onClick={() => editRow(row.id, { needsReview: false, isConfirmed: true })}>
                        {t('bill.verified')}
                      </button>
                    )}

                    {/* Quantity Edit */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-ink-muted font-medium">
                        Stock to add:
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1" step="1" disabled={!row.matchedItem}
                          value={row.convertedBaseQty ?? 0}
                          onChange={(e) => editRow(row.id, { convertedBaseQty: e.target.valueAsNumber || null })}
                          className="w-24 min-h-[38px] px-2 text-right rounded-lg bg-canvas border border-line text-sm font-bold text-ink tabular-nums"
                        />
                        <span className="text-xs font-semibold text-ink-muted">
                          {row.matchedItem ? row.matchedItem.baseUnit : (row.extractedUnit || 'units')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* In-flow Add Manually */}
            <button
              type="button"
              onClick={() => navigate('/stock/new')}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-2xl border border-dashed border-line text-ink-muted hover:text-ink font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Missed a product? Add manually</span>
            </button>
          </div>
        )}
      </div>

      {/* Pinned Bottom Confirm Action */}
      {snapState === 'review' && (
        <div className="fixed bottom-0 left-0 right-0 z-50 bg-surface/98 backdrop-blur-lg border-t border-line p-4 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-lg">
          <div className="max-w-md mx-auto">
            <button
              type="button"
              onClick={handleConfirmAll}
              disabled={blocked}
              className="w-full min-h-[56px] py-3.5 px-6 rounded-2xl bg-brand hover:bg-brand-dark disabled:opacity-40 text-white font-bold text-base shadow-md flex items-center justify-center gap-2 active:scale-98 transition-all"
            >
              <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
              <span>
                {practice ? t('bill.done') : `Confirm All & Add to Stock (${confirmedCount} items)`}
              </span>
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
};
