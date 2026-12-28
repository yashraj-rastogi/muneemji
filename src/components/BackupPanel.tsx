import { BalanceError } from '../domain/balances';
import { useState } from 'react';
import { useTranslation } from '../i18n';
import { inDemo } from '../db/schema';
import type { CountRow } from '../db/countSheet';
import type { Backup } from '../db/backup';

export function BackupPanel({ welcome = false }: { welcome?: boolean }) {
  const { t } = useTranslation();
  const [pass, password] = useState('');
  const [last, exported] = useState(() =>
    Number(localStorage.getItem('mj.lastExport')),
  );
  const [needsReview, setNeedsReview] = useState(false);
  const [checking, setChecking] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [readPass, setReadPass] = useState('');
  const [counts, setCounts] = useState<CountRow[]>([]);
  const [preview, setPreview] = useState<Backup>();
  const [message, setMessage] = useState('');
  if (inDemo) return null;

  const download = async (inventory: boolean, locked = false, recovery = false) => {
    try {
      const { snapshot, csv, recoveryCopy } = await import('../db/backup');
      const data = recovery ? undefined : await snapshot();
      const payload = !data ? await recoveryCopy(pass) : locked
        ? await (await import('../services/vault')).seal(data, pass)
        : data;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([inventory && data ? '\uFEFF' + csv(data) : JSON.stringify(payload)], {
          type: inventory ? 'text/csv' : 'application/json',
        }),
      );
      link.download =
        'MuneemJi-' +
        (data?.created ?? 'review-' + Date.now()) +
        (inventory ? '.csv' : locked ? '.locked.json' : '.json');
      link.click();
      if (data && !inventory) {
        setNeedsReview(false);
        localStorage.setItem('mj.lastExport', String(data.created));
        exported(data.created);
      }
      if (locked) password('');
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      setMessage(recovery ? t('backup.reviewSaved') : '');
    } catch (error) {
      if (error instanceof BalanceError) setNeedsReview(true);
      setMessage(t(error instanceof BalanceError ? 'backup.balanceError' : 'backup.error'));
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 space-y-2 text-sm">
      <h2 className="font-bold">
        {t(welcome ? 'backup.restore' : 'backup.title')}
      </h2>
      <p>{t('backup.scope')}</p>
      {!welcome && (
        <p>
          Last full export requested ·{' '}
          {last ? new Date(last).toLocaleString() : 'Never'}
          {Date.now() - last > 7 * 86400000 ? ' · Backup recommended' : ''}
        </p>
      )}
      {!welcome && (
        <details key={String(needsReview)} open={needsReview}>
          <summary className="py-3 font-bold">
            Password-protected backup
          </summary>
          <p>
            Keep the password separately. It cannot be recovered. Plain JSON and
            CSV are unencrypted.
          </p>
          <input
            type="password"
            autoComplete="new-password"
            className="w-full p-3 border border-line rounded-xl"
            placeholder="At least 12 characters"
            value={pass}
            onChange={(e) => password(e.target.value)}
          />
          <button
            className="w-full p-3 rounded-xl bg-brand text-white disabled:opacity-40"
            disabled={pass.length < 12}
            onClick={() => download(false, true)}
          >
            Save encrypted copy
          </button>
          {needsReview && (
            <div className="space-y-2">
              <p>{t('backup.reviewHint')}</p>
              <button disabled={pass.length < 12} className="w-full min-h-14 font-bold text-brand-dark disabled:opacity-40"
                onClick={() => download(false, true, true)}>
                {t('backup.review')}
              </button>
            </div>
          )}
        </details>
      )}
      {!welcome && (
        <div className="flex gap-2">
          <button
            className="flex-1 min-h-14 bg-brand text-white rounded-xl"
            onClick={() => download(false)}
          >
            {t('backup.json')}
          </button>
          <button
            className="flex-1 min-h-14 bg-brand-soft rounded-xl"
            onClick={() => download(true)}
          >
            CSV
          </button>
        </div>
      )}
      {!welcome && (
        <details>
          <summary className="py-3 font-bold">{t('sheet.title')}</summary>
          <p>{t('sheet.note')}</p>
          <input
            type="file"
            accept=".csv"
            className="w-full py-4"
            aria-label={t('sheet.title')}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setCounts([]);
              setMessage('');
              if (!file) return;
              try {
                setCounts(
                  await (
                    await import('../db/countSheet')
                  ).readSheet(await file.text()),
                );
              } catch {
                setMessage(t('sheet.error'));
              }
            }}
          />
          {!!counts.length && (
            <>
              <ul className="max-h-52 overflow-auto">
                {counts.map((r) => (
                  <li key={r.id}>
                    {r.name} · {r.qty} {r.unit}
                  </li>
                ))}
              </ul>
              <button
                className="min-h-14 text-brand-dark font-bold"
                onClick={async () => {
                  try {
                    await (await import('../db/countSheet')).saveSheet(counts);
                    setCounts([]);
                    setMessage(t('action.updateStock') + ' ✓');
                  } catch {
                    setMessage(t('sheet.error'));
                  }
                }}
              >
                {t('stock.countNow')} ({counts.length})
              </button>
            </>
          )}
        </details>
      )}
      {!welcome && (
        <button
          type="button"
          className="min-h-14 font-bold text-brand-dark"
          aria-expanded={verifyOpen}
          disabled={checking}
          onClick={() => {
            setVerifyOpen(!verifyOpen);
            setReadPass('');
            setPreview(undefined);
            setMessage('');
          }}
        >
          {t('backup.verify')}
        </button>
      )}
      {(welcome || verifyOpen) && (
        <>
          {!welcome && <p>{t('backup.verifyHint')}</p>}
          <input
            className="w-full p-3 rounded-xl border border-line"
            type="password"
            placeholder={t('backup.pass')}
            aria-label={t('backup.pass')}
            disabled={checking}
            value={readPass}
            onChange={(e) => {
              setReadPass(e.target.value);
              setPreview(undefined);
              setMessage('');
            }}
            autoComplete="off"
          />
          <input
            aria-label={t('backup.title') + ' JSON'}
            className="w-full min-h-14 pt-3"
            type="file"
            accept=".json"
            disabled={checking}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              setPreview(undefined);
              setMessage('');
              if (!f) return;
              setChecking(true);
              try {
                const { validateBackup } = await import('../db/backup');
                const raw = JSON.parse(await f.text());
                const locked = raw?.format === 'MuneemJi-locked-v1';
                setPreview(
                  validateBackup(
                    locked
                      ? await (
                          await import('../services/vault')
                        ).unseal(raw, readPass)
                      : raw,
                  ),
                );
                setReadPass('');
              } catch (error) {
                setMessage(t(error instanceof BalanceError ? 'backup.balanceError' : 'backup.badFile'));
              } finally {
                setChecking(false);
              }
            }}
          />
          {checking && <p role="status">{t('backup.checking')}</p>}
          {preview && (
            <div role="status">
              {!welcome && <p className="font-bold">{t('backup.verified')}</p>}
              <p>
                {new Date(preview.created).toLocaleString()} ·{' '}
                {t('backup.entries', { n: preview.book.length })}
              </p>
              <p>
                {t('backup.preview', {
                  items: preview.items.length,
                  moves: preview.movements.length,
                })}
              </p>
              {welcome && (
                <button
                  className="min-h-14 text-brand-dark font-bold"
                  onClick={async () => {
                    try {
                      const { restore } = await import('../db/backup');
                      await restore(preview);
                      location.replace('/');
                    } catch {
                      setMessage(t('backup.error'));
                    }
                  }}
                >
                  {t('backup.restore')}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <p role="alert">{message}</p>
    </section>
  );
}
