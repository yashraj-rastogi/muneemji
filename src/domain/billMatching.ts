import Fuse from 'fuse.js';
import type { Item, BaseUnit } from '../db/schema';
import type { ExtractedBillItem } from '../services/gemmaClient';

export interface MatchedBillRow {
  id: string; // unique row id
  rawText: string;
  nameGuess: string;
  matchedItem: Item | null;
  matchScore: number;
  extractedQty: number | null;
  extractedUnit: string | null;
  convertedBaseQty: number | null;
  needsReview: boolean;
  reviewReason?: string;
  isConfirmed: boolean;
}

/**
 * Match extracted lines against the shop's active inventory.
 */
export function matchBillItemsToInventory(
  extractedItems: ExtractedBillItem[],
  inventory: Item[]
): MatchedBillRow[] {
  const fuse = new Fuse(inventory, {
    keys: [
      { name: 'names.hi', weight: 0.35 },
      { name: 'names.en', weight: 0.3 },
      { name: 'names.hinglish', weight: 0.25 },
      { name: 'aliases', weight: 0.2 },
    ],
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
  });

  return extractedItems.map((extracted, idx) => {
    const norm = (s:string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
    const query = norm(extracted.name_guess);
    const exact = inventory.filter(item => [...Object.values(item.names), ...item.aliases]
      .some(name => query && norm(name) === query));
    const searchRes = exact.length ? [] : fuse.search(query);
    const candidate = searchRes[0]?.item;
    const compatible = candidate && extracted.unit && extracted.quantity &&
      convertToItemBaseUnit(extracted.quantity, extracted.unit, candidate.baseUnit, candidate.packSize).valid;
    const bestMatch = exact.length === 1 ? exact[0] : compatible ? candidate : null;
    const matchScore = exact.length === 1 ? 0 : searchRes[0]?.score ?? 1;

    let needsReview = false;
    let reviewReason = '';

    // 1. Check confidence & match score
    if (extracted.confidence < 0.6) {
      needsReview = true;
      reviewReason = 'Low text recognition confidence';
    } else if (!bestMatch || exact.length !== 1) {
      needsReview = true;
      reviewReason = bestMatch ? 'Uncertain item match' : 'Item not in catalogue';
    }

    // 2. Check quantity and unit
    if (extracted.quantity === null || extracted.quantity <= 0) {
      needsReview = true;
      reviewReason = 'Missing or unreadable quantity';
    }
    if (!extracted.unit) {
      needsReview = true;
      reviewReason = reviewReason || 'Missing unit';
    }

    // 3. Unit conversion
    let convertedBaseQty: number | null = null;
    if (bestMatch && extracted.quantity !== null && extracted.unit) {
      const conv = convertToItemBaseUnit(extracted.quantity, extracted.unit, bestMatch.baseUnit, bestMatch.packSize);
      if (conv.valid) {
        convertedBaseQty = conv.qty;
      } else {
        needsReview = true;
        reviewReason = conv.reason || 'Unit mismatch';
      }
    }

    if (extracted.unit && ['box','carton','packet'].includes(extracted.unit.toLowerCase())) {
      needsReview = true;
      reviewReason ||= 'Check the pack size and total base units';
    }
    if (extractedItems.some((other,n) => n !== idx && norm(other.name_guess) === query)) {
      needsReview = true;
      reviewReason = 'Repeated product. Check both lines.';
    }
    if (!bestMatch) convertedBaseQty = null;
    return {
      id: `row-${idx}-${Date.now()}`,
      rawText: extracted.raw_text,
      nameGuess: extracted.name_guess,
      matchedItem: bestMatch,
      matchScore,
      extractedQty: extracted.quantity,
      extractedUnit: extracted.unit,
      convertedBaseQty,
      needsReview,
      reviewReason,
      isConfirmed: !needsReview && bestMatch !== null && convertedBaseQty !== null,
    };
  });
}

/**
 * Convert quantity and unit to item's base unit.
 */
export function convertToItemBaseUnit(
  qty: number,
  unitStr: string,
  baseUnit: BaseUnit,
  packSize?: number
): { valid: boolean; qty: number; reason?: string } {
  const unit = unitStr.toLowerCase().trim();
  const invalid = (reason:string) => ({valid:false,qty:0,reason});
  let multiplier: number | undefined;
  if (unit === 'box' || unit === 'carton') {
    if (!Number.isSafeInteger(packSize) || !packSize || packSize < 1) return invalid('Unknown pack size');
    multiplier = packSize;
  } else if (unit === baseUnit) multiplier = 1;
  else if (baseUnit === 'g' && unit === 'kg') multiplier = 1000;
  else if (baseUnit === 'ml' && ['l','ltr','liter'].includes(unit)) multiplier = 1000;
  else if (baseUnit === 'pcs' && unit === 'dozen') multiplier = 12;
  else if (baseUnit === 'pcs' && unit === 'packet') multiplier = 1;
  if (!multiplier) return invalid('Incompatible unit');
  const total = qty * multiplier;
  const rounded = Math.round(total);
  if (!Number.isSafeInteger(rounded) || rounded < 1 || Math.abs(total-rounded)>1e-8)
    return invalid('Enter whole base units');
  return {valid:true,qty:rounded};
}
