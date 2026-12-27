import type { BaseUnit, Item } from '../db/schema';
import { paise } from './trade';

export type SaleRate = { amount: number; quantity: number };
export type PriceDraft = { price: string; quantity: string; tap: string };
const standard = (unit: BaseUnit) => unit === 'pcs' ? 1 : 1000;

export function priceDraft(unit: BaseUnit, item?: Item): PriceDraft {
  const amount = item?.saleRate?.amount ?? item?.sellPricePaise;
  return {
    price: amount === undefined ? '' : String(amount / 100),
    quantity: String(item?.saleRate?.quantity ?? standard(unit)),
    tap: String(item?.defaultSaleQty ?? standard(unit)),
  };
}

// Round once, after scaling the original pack price to the sold quantity.
export function saleAmount(rate: SaleRate, qty: number) {
  const divisor = BigInt(rate.quantity);
  const result = Number((BigInt(rate.amount) * BigInt(qty) + divisor / 2n) / divisor);
  if (!Number.isSafeInteger(result)) throw Error('Sale amount too large');
  return result;
}

export function parsePrice(draft: PriceDraft, unit: BaseUnit, mrp?: number) {
  const defaultSaleQty = Number(draft.tap);
  const valid = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 100000000;
  if (!/^\d+$/.test(draft.tap) || !valid(defaultSaleQty)) return null;
  if (!draft.price.trim()) return { defaultSaleQty, saleRate: undefined, sellPricePaise: undefined };
  const saleRate = { amount: paise(draft.price), quantity: Number(draft.quantity) };
  if (!/^\d+$/.test(draft.quantity) || !valid(saleRate.amount) || !valid(saleRate.quantity)) return null;
  if (BigInt(saleRate.amount) * BigInt(defaultSaleQty) > BigInt(Number.MAX_SAFE_INTEGER) * BigInt(saleRate.quantity)) return null;
  const scale = standard(unit);
  const sellPricePaise = saleAmount(saleRate, scale);
  if (!valid(sellPricePaise) || !saleAmount(saleRate, defaultSaleQty) ||
      (mrp !== undefined && saleRate.amount * scale > mrp * saleRate.quantity)) return null;
  return { defaultSaleQty, sellPricePaise, saleRate };
}

export function salePrice(item: Item, quantity: number) {
  const rate = item.saleRate ?? (item.sellPricePaise === undefined ? undefined :
    { amount: item.sellPricePaise, quantity: standard(item.baseUnit) });
  return rate && saleAmount(rate, quantity);
}
