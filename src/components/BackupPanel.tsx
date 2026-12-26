import { useState } from 'react';
import { useTranslation } from '../i18n';
import { inDemo } from '../db/schema';
import type { CountRow } from '../db/countSheet';
import type { Backup } from '../db/backup';

export function BackupPanel({welcome=false}:{welcome?:boolean}) {
  const {t} = useTranslation();
  const [counts,setCounts] = useState<CountRow[]>([]);
  const [preview,setPreview] = useState<Backup>();
  const [message,setMessage] = useState('');
  if (inDemo) return null;

  const download = async (inventory:boolean) => {
    try {
      const {snapshot,csv} = await import('../db/backup');
      const data = await snapshot();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([inventory?'\uFEFF'+csv(data):JSON.stringify(data)],{
        type:inventory?'text/csv':'application/json',
      }));
      link.download = 'MuneemJi-'+data.created+(inventory?'.csv':'.json');
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      setMessage('');
    } catch { setMessage(t('backup.error')); }
  };

  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-2 text-sm">
    <h2 className="font-bold">{t(welcome?'backup.restore':'backup.title')}</h2>
    <p>{t('backup.scope')}</p>
    {!welcome && <div className="flex gap-2">
      <button className="flex-1 min-h-14 bg-brand text-white rounded-xl" onClick={()=>download(false)}>{t('backup.json')}</button>
      <button className="flex-1 min-h-14 bg-brand-soft rounded-xl" onClick={()=>download(true)}>CSV</button>
    </div>}
    {!welcome && <details>
      <summary className="py-3 font-bold">{t('sheet.title')}</summary>
      <p>{t('sheet.note')}</p>
      <input type="file" accept=".csv" className="w-full py-4" aria-label={t('sheet.title')} onChange={async e=>{
        const file=e.target.files?.[0];
        e.target.value='';
        setCounts([]);
        setMessage('');
        if (!file) return;
        try { setCounts(await (await import('../db/countSheet')).readSheet(await file.text())); }
        catch { setMessage(t('sheet.error')); }
      }}/>
      {!!counts.length && <>
        <ul className="max-h-52 overflow-auto">{counts.map(r=><li key={r.id}>{r.name} · {r.qty} {r.unit}</li>)}</ul>
        <button className="min-h-14 text-brand-dark font-bold" onClick={async ()=>{
          try {
            await (await import('../db/countSheet')).saveSheet(counts);
            setCounts([]);
            setMessage(t('action.updateStock')+' ✓');
          } catch { setMessage(t('sheet.error')); }
        }}>{t('stock.countNow')} ({counts.length})</button>
      </>}
    </details>}
    {welcome && <>
      <input aria-label={t('backup.title')+' JSON'} className="w-full min-h-14 pt-3" type="file" accept=".json" onChange={async e=>{
        const f=e.target.files?.[0];
        e.target.value='';
        setPreview(undefined);
        setMessage('');
        if (!f) return;
        try {
          const {validateBackup}=await import('../db/backup');
          setPreview(validateBackup(JSON.parse(await f.text())));
        } catch { setMessage(t('backup.error')); }
      }}/>
      {preview && <div>
        <p>{new Date(preview.created).toLocaleString()}</p>
        <p>{t('backup.preview',{items:preview.items.length,moves:preview.movements.length})}</p>
        <button className="min-h-14 text-brand-dark font-bold" onClick={async ()=>{
          try {
            const {restore}=await import('../db/backup');
            await restore(preview);
            location.replace('/');
          } catch { setMessage(t('backup.error')); }
        }}>{t('backup.restore')}</button>
      </div>}
    </>}
    <p role="alert">{message}</p>
  </section>;
}
