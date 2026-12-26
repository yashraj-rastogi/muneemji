import { db, type PhotoJob, type Lang, type ShopType } from '../db/schema';
import { generateId } from '../lib/uuid';
import { resizeImageForUpload } from '../domain/imageResize';
import { fileKey } from '../db/invoice';
import type { ExtractedBillItem } from './gemmaClient';

export async function enqueue(file: File, lang: Lang, shopType: ShopType) {
  const id = await fileKey(file);
  const {base64,mimeType} = await resizeImageForUpload(file);
  const blob = new Blob([Uint8Array.from(atob(base64.split(',')[1]), c => c.charCodeAt(0))], {type:mimeType});
  if (!blob.size || blob.size > 2000000) throw new Error('Size');
  return db.transaction('rw', db.photoQueue, db.settings, async () => {
    if (await db.settings.get('invoice:'+id)) return null;
    if (!await db.photoQueue.get(id)) {
      await db.photoQueue.add({id, blob, mimeType, lang, shopType, createdAt:Date.now(), status:'queued'});
    }
    return id;
  });
}

async function extract(job: PhotoJob): Promise<ExtractedBillItem[]> {
  const imageBase64 = await new Promise<string>((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(job.blob!);
  });
  const {mimeType,lang,shopType} = job;
  const response = await fetch('/api/gemma/parse-bill', {
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({imageBase64,mimeType,lang,shopType}),
    signal:AbortSignal.timeout(35000),
  });
  if (!response.ok) throw new Error('Service');
  const result = await response.json();
  const items = result.data?.items;
  if (!result.ok || !Array.isArray(items) || !items.length || items.length > 80 ||
    !items.every(i => typeof i?.name_guess === 'string' && typeof i.raw_text === 'string' &&
      (i.quantity === null || Number.isFinite(i.quantity)) &&
      (i.unit === null || typeof i.unit === 'string') && Number.isFinite(i.confidence))) throw new Error('Invalid response');
  return items;
}

export async function processJob(id: string, request = extract) {
  const lease = generateId();
  const job = await db.transaction('rw', db.photoQueue, async () => {
    const current = await db.photoQueue.get(id);
    if (!current || !['queued','processing'].includes(current.status) || (current.nextAt ?? 0)>Date.now()) return;
    if (!current.blob) {
      await db.photoQueue.update(id,{status:'failed',error:'missing'});
      return;
    }
    await db.photoQueue.update(id,{status:'processing',lease,nextAt:Date.now()+60000});
    return current;
  });
  if (!job) return;
  const attempts = (job.attempts ?? 0)+1;
  let update: Partial<PhotoJob>;
  try {
    const items = await request(job);
    update = {status:'done',resultJson:JSON.stringify(items)};
  } catch {
    update = {status:attempts >= 3 ? 'failed':'queued', attempts, nextAt:Date.now()+attempts*15000};
  }
  await db.transaction('rw',db.photoQueue,async () => {
    if ((await db.photoQueue.get(id))?.lease === lease) {
      await db.photoQueue.update(id,{...update,lease:undefined});
    }
  });
}

let running = false;
export async function drain() {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    for (const job of await db.photoQueue.where('status').anyOf('queued','processing').toArray()) {
      if (!navigator.onLine) break;
      await processJob(job.id);
    }
  } finally { running = false; }
}
