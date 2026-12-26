import {expect,test} from 'vitest';
import { convertCatalogueToItem, getCatalogueForShopType } from '../catalogue';
import { matchBillItemsToInventory,convertToItemBaseUnit } from './billMatching';
const items = getCatalogueForShopType('kirana').slice(0,15).map(i=>convertCatalogueToItem(i));
const line = {name_guess:'Sugar',raw_text:'Sugar',quantity:0.5,unit:'kg',confidence:0.96};
test.each(['Sugar','चीनी','Cheeni',' SHAKKAR '])('recognises %s',name_guess=>{
  const [r]=matchBillItemsToInventory([{...line,name_guess}],items);
  expect([r.isConfirmed,r.matchedItem?.id,r.convertedBaseQty]).toEqual([true,'kirana.sugar',500]);
});
test.each([{name_guess:'Maggi',unit:'pcs'},{unit:'box'},{quantity:0.0001},{confidence:0.2},{unit:'l'}])('flags ambiguous input %o',patch=>{
  expect(matchBillItemsToInventory([{...line,...patch}],items)[0].needsReview).toBe(true);
});
test('duplicates and ambiguous aliases need review',()=>{
  expect(matchBillItemsToInventory([line,line],items).every(r=>r.needsReview)).toBe(true);
  expect(matchBillItemsToInventory([line],[...items,...items])[0].matchedItem).toBeNull();
});
test('no rounding into zero or whole pieces',()=>{
  expect(convertToItemBaseUnit(0.5,'pcs','pcs').valid).toBe(false);
  expect(convertToItemBaseUnit(2,'box','pcs',12).qty).toBe(24);
});
