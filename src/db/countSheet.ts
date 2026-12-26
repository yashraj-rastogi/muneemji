import { db } from './schema';
import { recordCount } from './ledger';

export type CountRow = {id:string; name:string; unit:string; qty:number; version:number};

// Match the shop's own export, including quoted names with commas.
export async function readSheet(text:string): Promise<CountRow[]> {
  const [header,...lines] = text.trim().split(/\r?\n/);
  if (header!=='Product,Quantity,Unit,Minimum,Confidence') throw new Error('Header');
  const items = (await db.items.toArray()).filter(i=>!i.archived);
  const seen = new Set<string>();
  const result: CountRow[] = [];
  for (const line of lines) {
    const cells = /^"((?:[^"]|"")*)",(\d*),(g|ml|pcs),\d+,[a-z]+$/.exec(line);
    if (!cells) throw new Error('Format');
    if (!cells[2]) continue;
    const name = cells[1].replaceAll('""','"');
    const matches = items.filter(i=>i.names.en===name && i.baseUnit===cells[3]);
    const qty = Number(cells[2]);
    if (matches.length!==1 || !Number.isSafeInteger(qty) || seen.has(matches[0].id)) throw new Error('Ambiguous');
    const id = matches[0].id;
    seen.add(id);
    result.push({id,name,unit:cells[3],qty,version:await db.movements.where('itemId').equals(id).count()});
  }
  if (!result.length) throw new Error('Empty');
  return result;
}

export function saveSheet(rows: CountRow[]) {
  return db.transaction('rw',db.items,db.movements,async ()=>{
    for (const row of rows) {
      const item = await db.items.get(row.id);
      if (!item || item.archived || item.baseUnit!==row.unit || item.names.en!==row.name ||
          await db.movements.where('itemId').equals(row.id).count()!==row.version) throw new Error('Changed');
      await recordCount(row.id,row.qty,'shelfwalk');
    }
  });
}
