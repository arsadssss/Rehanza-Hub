// Updated pricing — 1 Jan 2027 (Amazon/Flipkart Lifestyle bottle Low/Medium/High, Sir 31 Dec 2026)
// Source: Makhana chat (17 Dec 2026, cost ₹600/kg, margin 10%),
// Myntra/Amazon/Flipkart chats + live panel prices (17 Dec 2026),
// Flipkart formula (memory): Total = cost + ₹60, Target = Total × 1.15,
// Seller = Target ÷ 0.994, Listing = Seller + logistics, offer-proof = Listing ÷ 0.9.
// Costs: Bottle ₹115/pc, Juicer ₹170, Mini Juicer ₹145, Makhana ₹600/kg.

export interface PricingRow {
  pack: string;
  cost: number;
  price: number; // List / Selling price set karna hai
  mrp?: number | null; // MRP (kata hua dikhega), na ho to null
  bank: number | null; // Bank me aayega (settlement)
  profit: number | null;
  note?: string;
}
export interface PricingGroup {
  product: 'Makhana' | 'Water Steel Bottle' | 'Manual Hand Juicer';
  variant: string; // Ads+Promo / Bina Ads+Promo / Updated
  source: string;
  rows: PricingRow[];
}
export type PricingPlatform = 'Amazon' | 'Flipkart' | 'Meesho' | 'Myntra';

const mk = (pack: string, grams: number, price: number, bank: number, profit: number, note?: string): PricingRow =>
  ({ pack, cost: Math.round(grams * 0.6), price, bank, profit, note });

// MRP ladders (updated pricing sheet / panel, 17 Dec 2026):
// Amazon Makhana M2 MRPs reload-verified 17 Dec; Flipkart M4 MRPs from listing QC.
// Meesho/Myntra Makhana use the Flipkart MRP ladder (same printed MRP).
const MRP_MAKHANA_AMAZON = [623, 698, 785, 1223, 1473, 1623];
const MRP_MAKHANA = [449, 499, 549, 599, 749, 899];
const withMrp = (rows: PricingRow[], ladder: number[]): PricingRow[] =>
  rows.map((r, i) => ({ ...r, mrp: ladder[i] ?? r.mrp ?? null }));

// Bottle/Juicer both-variant hisab (standing formula, memory):
// With Ads+Promo: total = cost + 60 (packaging/ads/return 20 each), margin 15%,
// bank target = total x 1.15. Without: total = cost + 40 (no ads), margin 15%.
// Listing price = bank target + platform deduction taken from the known
// With-variant price of the same platform/product. MRP = price x 2.5
// (Amazon rule, memory); Myntra MRP = price x 1.92 (matches live style MRPs).
function bothVariants(
  packs: { pack: string; cost: number; withPrice: number; withBank?: number | null; note?: string }[],
  mrpFactor = 2.5,
): { withRows: PricingRow[]; withoutRows: PricingRow[] } {
  const withRows: PricingRow[] = [];
  const withoutRows: PricingRow[] = [];
  for (const p of packs) {
    const bankWith = p.withBank ?? Math.round((p.cost + 60) * 1.15);
    const deduction = Math.max(p.withPrice - bankWith, 0);
    const bankWithout = Math.round((p.cost + 40) * 1.15);
    const priceWithout = bankWithout + deduction;
    withRows.push({
      pack: p.pack, cost: p.cost, price: p.withPrice,
      mrp: Math.round(p.withPrice * mrpFactor), bank: bankWith,
      profit: Math.round((p.cost + 60) * 0.15), note: p.note,
    });
    withoutRows.push({
      pack: p.pack, cost: p.cost, price: priceWithout,
      mrp: Math.round(priceWithout * mrpFactor), bank: bankWithout,
      profit: Math.round((p.cost + 40) * 0.15),
      note: 'Formula: cost+packaging+return, 15% margin',
    });
  }
  return { withRows, withoutRows };
}

const bottlePacks = (prices: number[]) =>
  prices.map((price, i) => ({ pack: `Pack of ${i + 1}`, cost: 115 * (i + 1), withPrice: price }));
// Amazon Lifestyle bottle naye price (30 Dec 2026 live update): Low/Medium/High
// Break-even: P1 267, P2 344, P3 477, P4 612, P5 802, P6 937. Profit = price - break-even.
const ladder = (packs: {n:number; prices:number[]; breakEven?:number; kata?:number; mrp?:number}[]): PricingRow[] =>
  packs.flatMap(({n, prices, breakEven, kata, mrp}) => prices.map((price, i) => {
    const cost = 115 * n;
    const label = ['Low','Medium','High'][i] || `Option ${i+1}`;
    const profit = breakEven !== undefined ? price - breakEven : (price - (kata||0)) - (cost + 60);
    const bank = breakEven !== undefined ? cost + 60 + profit : price - (kata||0);
    return { pack: `Pack of ${n} · ${label}`, cost, price, mrp: mrp ?? Math.round(price * 2.5), bank, profit, note: 'Lifestyle listing price' };
  }));
const amazonBottleRows = ladder([
  {n:1, prices:[299,319,336], breakEven:267},
  {n:2, prices:[399,416,436], breakEven:344},
  {n:3, prices:[549,565,586], breakEven:477},
  {n:4, prices:[699,736,749], breakEven:612},
  {n:5, prices:[899], breakEven:802},
  {n:6, prices:[999,1049,1156], breakEven:937},
]);
const amazonJuicer = bothVariants([
  { pack: 'Big Juicer (Orange)', cost: 170, withPrice: 499 },
  { pack: 'Big Juicer (Green)', cost: 170, withPrice: 449 },
  { pack: 'Mini Juicer', cost: 145, withPrice: 379 },
]);
// Flipkart formula listing = seller + logistics (66 single / 83 multi)
const flipkartPacks = (unitCost: number, packs: number[]) => packs.map((n) => {
  const cost = unitCost * n;
  const seller = ((cost + 60) * 1.15) / 0.994;
  return { pack: `Pack of ${n}`, cost, withPrice: Math.round(seller + (n === 1 ? 66 : 83)), withBank: Math.round(seller), note: `Offer-proof ₹${Math.round((seller + (n === 1 ? 66 : 83)) / 0.9)}` };
});
// Flipkart Lifestyle bottle target (Sir 31 Dec 2026): Low/Medium/High, Pack of 5 listing nahi hai.
// Kata (price-bank) panel se: P1 76, P2 95, P3 136, P4 137, P6 138.
const flipkartBottleRows = ladder([
  {n:1, prices:[279,299,319], kata:76, mrp:499},
  {n:2, prices:[399,439,469], kata:95, mrp:899},
  {n:3, prices:[570,589,629], kata:136, mrp:899},
  {n:4, prices:[699,749,799], kata:137, mrp:1299},
  {n:6, prices:[999,1049,1099], kata:138, mrp:1899},
]);
const flipkartJuicer = bothVariants([
  ...flipkartPacks(170, [1, 2, 3]),
  { pack: 'Mini Juicer', cost: 145, withPrice: Math.round(((145 + 60) * 1.15) / 0.994 + 66), withBank: Math.round(((145 + 60) * 1.15) / 0.994) },
]);
const meeshoBottle = bothVariants([
  { pack: 'Steel Bottle 1L (Pack of 1)', cost: 115, withPrice: 182, note: 'Lifestyle active listing' },
  { pack: 'Smart Temperature 500ml', cost: 115, withPrice: 269, note: 'Shop listing' },
]);
// Meesho: shipping added separately in panel, price close to bank (Makhana pattern +9)
const meeshoJuicer = bothVariants([
  { pack: 'Big Juicer', cost: 170, withPrice: Math.round((170 + 60) * 1.15) + 9, note: 'Formula price, shipping separate in panel' },
  { pack: 'Mini Juicer', cost: 145, withPrice: Math.round((145 + 60) * 1.15) + 9, note: 'Formula price, shipping separate in panel' },
]);
const myntraBottle = bothVariants([
  { pack: 'Pack of 1', cost: 115, withPrice: 346, note: 'Updated price live' },
  { pack: 'Pack of 2', cost: 230, withPrice: 537, note: 'Updated price' },
  { pack: 'Pack of 3', cost: 345, withPrice: 738, withBank: 494, note: 'Target price' },
  { pack: 'Pack of 4', cost: 460, withPrice: 961, note: 'Formula price' },
  { pack: 'Pack of 5', cost: 575, withPrice: 1185, note: 'Target price' },
  { pack: 'Pack of 6', cost: 690, withPrice: 1355, note: 'Target price' },
], 1.92);
// Myntra juicer: deduction from bottle Pack of 1 (346 - 201 = 145)
const myntraJuicer = bothVariants([
  { pack: 'Big Juicer', cost: 170, withPrice: Math.round((170 + 60) * 1.15) + 145, note: 'Formula price' },
  { pack: 'Mini Juicer', cost: 145, withPrice: Math.round((145 + 60) * 1.15) + 145, note: 'Formula price' },
], 1.92);

export const PRICING_UPDATED = '1 Jan 2027';

export const PRICING: Record<PricingPlatform, PricingGroup[]> = {
  Amazon: [
    {
      product: 'Makhana', variant: 'With Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 249, 165, 15, 'New listing +₹4 price'),
        mk('200g', 200, 284, 199, 19, 'New listing +₹4 price'),
        mk('250g', 250, 318, 231, 21, 'New listing +₹4 price'),
        mk('300g', 300, 379, 264, 24, 'New listing +₹4 price'),
        mk('400g', 400, 449, 331, 31, 'New listing +₹4 price'),
        mk('500g', 500, 574, 396, 36, 'New listing +₹4 price'),
      ], MRP_MAKHANA_AMAZON)
    },
    {
      product: 'Makhana', variant: 'Without Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 211, 144, 14), mk('200g', 200, 244, 177, 17),
        mk('250g', 250, 277, 210, 20), mk('300g', 300, 335, 243, 23),
        mk('400g', 400, 401, 309, 29), mk('500g', 500, 490, 374, 34),
      ], MRP_MAKHANA_AMAZON)
    },
    {
      product: 'Water Steel Bottle', variant: 'Low / Medium / High (Lifestyle)', source: 'Amazon Lifestyle live price, 30 Dec 2026',
      rows: amazonBottleRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'With Ads + Promo', source: 'Amazon panel live price + formula bank/MRP, 17 Dec 2026',
      rows: amazonJuicer.withRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: amazonJuicer.withoutRows,
    },
  ],
  Flipkart: [
    {
      product: 'Makhana', variant: 'With Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 246, 177, 15), mk('200g', 200, 281, 212, 18),
        mk('250g', 250, 316, 247, 21), mk('300g', 300, 366, 282, 24),
        mk('400g', 400, 437, 352, 30), mk('500g', 500, 507, 421, 36),
      ], MRP_MAKHANA)
    },
    {
      product: 'Makhana', variant: 'Without Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 213, 144, 13), mk('200g', 200, 246, 177, 16),
        mk('250g', 250, 279, 210, 19), mk('300g', 300, 327, 243, 22),
        mk('400g', 400, 395, 310, 28), mk('500g', 500, 462, 376, 34),
      ], MRP_MAKHANA)
    },
    {
      product: 'Water Steel Bottle', variant: 'Low / Medium / High (Lifestyle)', source: 'Flipkart Lifestyle target price, Sir 31 Dec 2026',
      rows: flipkartBottleRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'With Ads + Promo', source: 'Flipkart formula: (cost+60)x1.15/0.994+logistics',
      rows: flipkartJuicer.withRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: flipkartJuicer.withoutRows,
    },
  ],
  Meesho: [
    {
      product: 'Makhana', variant: 'With Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 174, 165, 15), mk('200g', 200, 208, 198, 18),
        mk('250g', 250, 243, 231, 21), mk('300g', 300, 278, 264, 24),
        mk('400g', 400, 347, 330, 30), mk('500g', 500, 417, 396, 36),
      ], MRP_MAKHANA)
    },
    {
      product: 'Makhana', variant: 'Without Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 143, 143, 13), mk('200g', 200, 176, 176, 16),
        mk('250g', 250, 209, 209, 19), mk('300g', 300, 242, 242, 22),
        mk('400g', 400, 308, 308, 28), mk('500g', 500, 374, 374, 34),
      ], MRP_MAKHANA)
    },
    {
      product: 'Water Steel Bottle', variant: 'With Ads + Promo', source: 'Meesho panel live price + formula bank/MRP, 17 Dec 2026',
      rows: meeshoBottle.withRows,
    },
    {
      product: 'Water Steel Bottle', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: meeshoBottle.withoutRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'With Ads + Promo', source: 'Formula price, shipping separate in panel',
      rows: meeshoJuicer.withRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: meeshoJuicer.withoutRows,
    },
  ],
  Myntra: [
    {
      product: 'Makhana', variant: 'With Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 236, 165, 15), mk('200g', 200, 274, 198, 18),
        mk('250g', 250, 312, 231, 21), mk('300g', 300, 351, 264, 24),
        mk('400g', 400, 427, 330, 30), mk('500g', 500, 490, 396, 36),
      ], MRP_MAKHANA)
    },
    {
      product: 'Makhana', variant: 'Without Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: withMrp([
        mk('150g', 150, 200, 143, 13), mk('200g', 200, 236, 176, 16),
        mk('250g', 250, 272, 209, 19), mk('300g', 300, 309, 242, 22),
        mk('400g', 400, 382, 308, 28), mk('500g', 500, 455, 374, 34),
      ], MRP_MAKHANA)
    },
    {
      product: 'Water Steel Bottle', variant: 'With Ads + Promo', source: 'Myntra chat updated pricing, 16 Dec 2026',
      rows: myntraBottle.withRows,
    },
    {
      product: 'Water Steel Bottle', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: myntraBottle.withoutRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'With Ads + Promo', source: 'Formula price (Myntra deduction from bottle)',
      rows: myntraJuicer.withRows,
    },
    {
      product: 'Manual Hand Juicer', variant: 'Without Ads + Promo', source: 'Formula: cost+packaging+return, 15% margin',
      rows: myntraJuicer.withoutRows,
    },
  ],
};
