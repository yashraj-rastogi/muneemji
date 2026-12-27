import { z } from 'zod';
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const key = z.string().min(1).max(300);
export const lineSchema = z.object({
  item: key,
  name: key,
  unit: z.enum(['pcs', 'ml', 'g']),
  qty: amount.positive(),
  price: amount.positive(),
  cost: amount.optional(),
  prior: amount.positive().optional(), // previously refunded base units
});
export const entrySchema = z.object({
  id: key,
  at: amount,
  kind: z.enum([
    'bill',
    'refund',
    'collection',
    'order',
    'delivery',
    'payment',
    'purchaseReturn',
  ]),
  party: z.string().max(150),
  phone: z.string().max(16),
  mode: z.enum(['Cash', 'UPI', 'Credit']),
  total: amount.positive(),
  discount: amount,
  lines: z.array(lineSchema).max(200),
  against: key.optional(),
}).refine(e => e.kind === 'refund' || !e.lines.some(l => l.prior));
export type Entry = z.infer<typeof entrySchema>;
export type Line = z.infer<typeof lineSchema>;
export const money = (paise: number) => '₹' + (paise / 100).toFixed(2);
export function paise(s: string) {
  return /^\d{1,8}(\.\d{1,2})?$/.test(s.trim())
    ? Math.round(Number(s) * 100)
    : NaN;
}
export function value(line: Line, price = line.price) {
  const prior = line.prior ?? 0;
  const amount = price * (line.qty + prior);
  if (!Number.isSafeInteger(amount)) return NaN;
  const scale = line.unit === 'pcs' ? 1 : 1000;
  return Math.round(amount / scale) - Math.round(price * prior / scale);
}
export function subtotal(lines: Line[]) {
  return lines.reduce((total, l) => total + value(l), 0);
}
