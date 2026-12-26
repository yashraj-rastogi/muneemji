import { expect, test } from 'vitest';
import { ItemSearchIndex } from '../src/domain/search';
import { getStockState } from '../src/domain/stock';
import { getCatalogueForShopType, convertCatalogueToItem } from '../src/catalogue';
import type { Movement } from '../src/db/schema';

test('synthetic inventory benchmark',()=>{
  const catalogue=getCatalogueForShopType('kirana');
  const products=Array.from({length:2000},(_,i)=>convertCatalogueToItem(catalogue[i%catalogue.length],'local',String(i)));
  const index=new ItemSearchIndex(products);
  const ledger:Movement[]=Array.from({length:100000},(_,i)=>({
    id:String(i),itemId:String(i%2000),shopId:'local',at:i,type:i<2000?'COUNT':'SALE',
    source:'tap',qty:i<2000?100:1,
  }));
  const searches:number[]=[],summaries:number[]=[];
  for(let run=0;run<20;run++){
    const start=performance.now();
    const hits=index.search(['Sugar','Cheeni','चीनी','Shakkar'][run%4]);
    const mid=performance.now();
    const groups=new Map<string,Movement[]>();
    for(const movement of ledger){
      if(!groups.has(movement.itemId)) groups.set(movement.itemId,[]);
      groups.get(movement.itemId)!.push(movement);
    }
    const balances=products.map(p=>getStockState(groups.get(p.id)!).qty);
    summaries.push(performance.now()-mid);
    searches.push(mid-start);
    expect(hits.length).toBeGreaterThan(0);
    expect(balances.every(q=>q===51)).toBe(true);
  }
  const p95=(xs:number[])=>Number(xs.sort((a,b)=>a-b)[18].toFixed(2));
  console.log(JSON.stringify({runs:20,products:products.length,movements:ledger.length,searchP95ms:p95(searches),projectionP95ms:p95(summaries)}));
},30000);
