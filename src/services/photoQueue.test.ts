import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { db, type PhotoJob } from '../db/schema';
import { processJob } from './photoQueue';

const job: PhotoJob = {id:'a',lang:'en',shopType:'kirana',createdAt:0,status:'queued',blob:new Blob(['abc']),mimeType:'image/jpeg'};
test('one claimant processes a photo and a stale lease can be reclaimed',async () => {
  await db.photoQueue.put({...job,status:'processing',nextAt:1});
  let calls=0;
  const process = () => processJob(job.id,async () => { calls++; return []; });
  await Promise.all([process(),process()]);
  expect(calls).toBe(1);
  expect((await db.photoQueue.get(job.id))?.status).toBe('done');
  expect(await db.movements.count()).toBe(0);
});
test('failed network requests back off and stop after three attempts',async () => {
  await db.photoQueue.put(job);
  for(let attempt=1;attempt<=3;attempt++){
    await db.photoQueue.update(job.id,{nextAt:0});
    await processJob(job.id,async () => {throw new Error();});
    expect((await db.photoQueue.get(job.id))?.status).toBe(attempt===3?'failed':'queued');
  }
});
test('removed photos cannot return after late responses',async () => {
  await db.photoQueue.put(job);
  await processJob(job.id,async () => {await db.photoQueue.delete(job.id);return [];});
  expect(await db.photoQueue.count()).toBe(0);
});
test('old metadata-only records require recapture',async () => {
  await db.photoQueue.put({...job,blob:undefined});
  await processJob(job.id);
  expect((await db.photoQueue.get(job.id))?.error).toBe('missing');
});
