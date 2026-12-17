// Updated pricing — 17 Dec 2026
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

export const PRICING_UPDATED = '17 Dec 2026';

export const PRICING: Record<PricingPlatform, PricingGroup[]> = {
  Amazon: [
    {
      product: 'Makhana', variant: 'Ads + Promo (5%)', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 249, 165, 15, 'Nayi listing +₹4 price'),
        mk('200g', 200, 284, 199, 19, 'Nayi listing +₹4 price'),
        mk('250g', 250, 318, 231, 21, 'Nayi listing +₹4 price'),
        mk('300g', 300, 379, 264, 24, 'Nayi listing +₹4 price'),
        mk('400g', 400, 449, 331, 31, 'Nayi listing +₹4 price'),
        mk('500g', 500, 574, 396, 36, 'Nayi listing +₹4 price'),
      ],
    },
    {
      product: 'Makhana', variant: 'Bina Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 211, 144, 14), mk('200g', 200, 244, 177, 17),
        mk('250g', 250, 277, 210, 20), mk('300g', 300, 335, 243, 23),
        mk('400g', 400, 401, 309, 29), mk('500g', 500, 490, 374, 34),
      ],
    },
    {
      product: 'Water Steel Bottle', variant: 'Live Price (Panel)', source: 'Amazon panel, 17 Dec 2026',
      rows: [1, 2, 3, 4, 5, 6].map((n) => ({
        pack: `Pack of ${n}`, cost: 115 * n,
        price: [365, 580, 677, 823, 1091, 1356][n - 1], bank: null, profit: null,
        note: 'SLBT3 family live price',
      })),
    },
    {
      product: 'Manual Hand Juicer', variant: 'Live Price (Panel)', source: 'Amazon panel, 17 Dec 2026',
      rows: [
        { pack: 'Big Juicer (Orange)', cost: 170, price: 499, bank: null, profit: null },
        { pack: 'Big Juicer (Green)', cost: 170, price: 449, bank: null, profit: null },
        { pack: 'Mini Juicer', cost: 145, price: 379, bank: null, profit: null },
      ],
    },
  ],
  Flipkart: [
    {
      product: 'Makhana', variant: 'Ads + Promo (5%)', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 246, 177, 15), mk('200g', 200, 281, 212, 18),
        mk('250g', 250, 316, 247, 21), mk('300g', 300, 366, 282, 24),
        mk('400g', 400, 437, 352, 30), mk('500g', 500, 507, 421, 36),
      ],
    },
    {
      product: 'Makhana', variant: 'Bina Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 213, 144, 13), mk('200g', 200, 246, 177, 16),
        mk('250g', 250, 279, 210, 19), mk('300g', 300, 327, 243, 22),
        mk('400g', 400, 395, 310, 28), mk('500g', 500, 462, 376, 34),
      ],
    },
    {
      product: 'Water Steel Bottle', variant: 'Formula (15% margin)', source: 'Formula se: (cost+₹60)×1.15÷0.994+logistics',
      rows: [1, 2, 3, 4, 5, 6].map((n) => {
        const cost = 115 * n, total = cost + 60, target = total * 1.15;
        const seller = target / 0.994, logistics = n === 1 ? 66 : 83;
        return { pack: `Pack of ${n}`, cost, price: Math.round(seller + logistics), bank: Math.round(seller), profit: Math.round(target - total), note: `Offer-proof ₹${Math.round((seller + logistics) / 0.9)}` };
      }),
    },
    {
      product: 'Manual Hand Juicer', variant: 'Formula (15% margin)', source: 'Formula se: (cost+₹60)×1.15÷0.994+logistics',
      rows: [1, 2, 3].map((n) => {
        const cost = 170 * n, total = cost + 60, target = total * 1.15;
        const seller = target / 0.994, logistics = n === 1 ? 66 : 83;
        return { pack: `Pack of ${n}`, cost, price: Math.round(seller + logistics), bank: Math.round(seller), profit: Math.round(target - total), note: `Offer-proof ₹${Math.round((seller + logistics) / 0.9)}` };
      }),
    },
  ],
  Meesho: [
    {
      product: 'Makhana', variant: 'Ads + Promo (5%)', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 174, 165, 15), mk('200g', 200, 208, 198, 18),
        mk('250g', 250, 243, 231, 21), mk('300g', 300, 278, 264, 24),
        mk('400g', 400, 347, 330, 30), mk('500g', 500, 417, 396, 36),
      ],
    },
    {
      product: 'Makhana', variant: 'Bina Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 143, 143, 13), mk('200g', 200, 176, 176, 16),
        mk('250g', 250, 209, 209, 19), mk('300g', 300, 242, 242, 22),
        mk('400g', 400, 308, 308, 28), mk('500g', 500, 374, 374, 34),
      ],
    },
    {
      product: 'Water Steel Bottle', variant: 'Live Price (Panel)', source: 'Meesho panel, 16-17 Dec 2026',
      rows: [
        { pack: 'Steel Bottle 1L (Pack of 1)', cost: 115, price: 182, bank: null, profit: null, note: 'Lifestyle active listing' },
        { pack: 'Smart Temperature 500ml', cost: 115, price: 269, bank: null, profit: null, note: 'Shop listing' },
      ],
    },
  ],
  Myntra: [
    {
      product: 'Makhana', variant: 'Ads + Promo (5%)', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 236, 165, 15), mk('200g', 200, 274, 198, 18),
        mk('250g', 250, 312, 231, 21), mk('300g', 300, 351, 264, 24),
        mk('400g', 400, 427, 330, 30), mk('500g', 500, 490, 396, 36),
      ],
    },
    {
      product: 'Makhana', variant: 'Bina Ads + Promo', source: 'Makhana chat, 17 Dec 2026',
      rows: [
        mk('150g', 150, 200, 143, 13), mk('200g', 200, 236, 176, 16),
        mk('250g', 250, 272, 209, 19), mk('300g', 300, 309, 242, 22),
        mk('400g', 400, 382, 308, 28), mk('500g', 500, 455, 374, 34),
      ],
    },
    {
      product: 'Water Steel Bottle', variant: 'Updated Pricing', source: 'Myntra chat, 16 Dec 2026',
      rows: [
        { pack: 'Pack of 1', cost: 115, price: 346, bank: null, profit: null, note: 'Updated price live' },
        { pack: 'Pack of 2', cost: 230, price: 537, bank: null, profit: null, note: 'Updated price' },
        { pack: 'Pack of 3', cost: 345, price: 738, bank: 494, profit: null, note: 'Nayi listing 49051286, target price' },
        { pack: 'Pack of 5', cost: 575, price: 1185, bank: null, profit: null, note: 'Target price' },
        { pack: 'Pack of 6', cost: 690, price: 1355, bank: null, profit: null, note: 'Target price' },
      ],
    },
  ],
};
