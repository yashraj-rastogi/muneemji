import Dexie, { type Table } from 'dexie';

export type Lang = 'hi' | 'en' | 'hinglish';
export type BaseUnit = 'g' | 'ml' | 'pcs';
export type ShopType = 'kirana' | 'stationery' | 'hardware' | 'general';
export type Category =
  | 'staples' | 'oil_ghee' | 'pulses' | 'spices' | 'snacks' | 'biscuits'
  | 'beverages' | 'dairy' | 'personal_care' | 'household'
  | 'stationery_paper' | 'stationery_writing'
  | 'hardware_tools' | 'hardware_fasteners' | 'electrical' | 'other';

export type MovementType = 'SALE' | 'RETURN_OUT' | 'STOCK_IN' | 'COUNT' | 'KHATAM' | 'MISSED' | 'VOID';
export type MovementSource = 'tap' | 'chips' | 'shelfwalk' | 'gemma' | 'scan' | 'seed' | 'system';

export interface Item {
  id: string;                 // uuid
  shopId: string;             // 'local'
  catalogueId?: string;       // link to starter catalogue entry
  names: { hi: string; en: string; hinglish: string };
  aliases: string[];          // extra search terms in any script
  category: Category;
  emoji?: string;
  baseUnit: BaseUnit;
  defaultSaleQty: number;     // base units logged by a single tap
  chips: number[];            // quick-pick quantities, base units
  minQty: number;             // base units; low-stock threshold
  packSize?: number;          // base units per distributor pack (for rounding)
  supplierId?: string;
  mrpPaise?: number;
  sellPricePaise?: number;    // per piece, kg or litre
  saleRate?: import('../domain/saleRate').SaleRate;
  costPricePaise?: number;    // reserved
  createdAt: number;
  archived?: boolean;
  hiddenByShopType?: boolean;
}

export interface Movement {
  id: string;                 // uuid
  shopId: string;             // 'local'
  itemId: string;
  type: MovementType;
  qty: number;                // base units (0 for KHATAM and VOID)
  at: number;                 // epoch ms
  source: MovementSource;
  salePaise?: number;
  costPaise?: number;
  productName?: string;
  refId?: string;             // VOID: id of the voided movement
  batch?: { expiry?: string; lot?: string };  // reserved ('YYYY-MM')
  note?: string;
}

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  whatsapp?: string;          // digits with country code, e.g. '919876543210'
  leadTimeDays: number;       // default 2
}

export interface BarcodeMap {
  code: string;
  itemId: string;
  createdAt: number;
}

export interface PhotoJob {
  id: string;
  blob?: Blob;
  lease?: string;
  nextAt?: number;
  attempts?: number;
  mimeType: string;
  lang: Lang;
  shopType: ShopType;
  status: 'queued' | 'processing' | 'done' | 'failed';
  createdAt: number;
  resultJson?: string;
  error?: string;
}

export interface Setting {
  key: string;
  value: unknown;
}

export type Confidence = 'counted' | 'estimated' | 'unknown';

export interface StockState {
  qty: number | null;
  confidence: Confidence;
  negative: boolean;
  baselineAt: number | null;
}

export class MuneemJiDB extends Dexie {
  items!: Table<Item, string>;
  movements!: Table<Movement, string>;
  suppliers!: Table<Supplier, string>;
  barcodes!: Table<BarcodeMap, string>;
  photoQueue!: Table<PhotoJob, string>;
  alerts!: Table<import("../services/alerts").StockAlert,string>;
  book!: Table<import('../domain/trade').Entry, string>;
  settings!: Table<Setting, string>;

  constructor(name = 'MuneemJiDB') {
    super(name);
    this.version(1).stores({
      items: 'id, shopId, category, supplierId',
      movements: 'id, shopId, itemId, [itemId+at], at, type',
      suppliers: 'id, shopId',
      barcodes: 'code, itemId',
      photoQueue: 'id, status, createdAt',
      settings: 'key',
    });
    this.version(2).stores({
      movements: 'id, shopId, itemId, [itemId+at], at, type, source, refId',
    });
    this.version(3).stores({ book:'id, at, kind, party, against' });
    this.version(4).stores({alerts:'id,itemId,at'});
  }
}

export const inDemo = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('mj.demo') === '1';
export const demoDb = new MuneemJiDB('MuneemJiDemo');
export const db = inDemo ? demoDb : new MuneemJiDB();

export function switchShop(demo: boolean) {
  if (demo) sessionStorage.setItem('mj.demo', '1');
  else sessionStorage.removeItem('mj.demo');
  window.location.replace('/');
}
