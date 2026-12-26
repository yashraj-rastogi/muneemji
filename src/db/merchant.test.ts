import 'fake-indexeddb/auto';
import {test,expect} from 'vitest';
import {db} from './schema';
import {recordSale,recordStockIn,recordCount,recordKhatam,voidMovement} from './ledger';
import {remainingLots} from '../domain/stock';
import {phoneNumber} from '../domain/share';

test('last packet can only be sold once across two tabs',async()=>{
  await recordCount('biscuit',1);
  const result=await Promise.allSettled([recordSale('biscuit',1),recordSale('biscuit',1)]);
  expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  await expect(recordSale('biscuit',1)).rejects.toThrow('INSUFFICIENT');
});
test('consume earlier expiry first and discard depleted batches',async()=>{
  const lots=async()=>remainingLots(await db.movements.where('itemId').equals('tea').toArray());
  await recordStockIn('tea',4,'chips',{expiry:'2027-05'});
  await recordStockIn('tea',2,'chips',{expiry:'2027-01'});
  const sale=await recordSale('tea',3);
  expect(await lots()).toEqual([{expiry:'2027-05',qty:3}]);
  await voidMovement(sale.id);
  expect((await lots())[0].qty).toBe(2);
  await recordKhatam('tea');
  await new Promise(resolve=>setTimeout(resolve,5));
  await recordStockIn('tea',12);
  expect(await lots()).toEqual([{qty:12}]);
});
test('supplier numbers',()=>{
  expect(phoneNumber('123')).toBe('');
  expect(phoneNumber('98765 43210')).toBe('919876543210');
  expect(phoneNumber('+91 9876543210')).toBe('919876543210');
});
