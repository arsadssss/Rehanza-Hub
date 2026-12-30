# Marketplace Reconciliation Research — Meesho, Flipkart, Amazon, Myntra

Researched 30 Dec 2026 for the Rehanza-Hub CRM reconciliation feature.
Sources are listed at the end. Anything not confirmed by a source is
marked **UNCONFIRMED** — do not guess it later; verify from a real
panel download first.

## Common method (all four platforms)

1. Download the **Orders report** for one full month. This is the master
   list; everything else is matched to these orders.
2. Download the **Payments/Settlement report** for the same month **and
   the next month** (late settlements, refunds and adjustments land in
   the following cycle). Meesho guidance: reconcile a month only after
   ~20 days into the next month.
3. Match payment rows to orders on the order/item ID (platform-specific
   key below). One order can have several payment rows (sale, refund,
   adjustment) — aggregate them per order before judging paid/pending.
4. Fill **SKU cost + packaging** once (shared Cost Master). Orders with
   no cost configured stay out of profit — never use a guessed average.
5. **Profit = net settlement received − product cost − packaging − ads
   + TCS + TDS** (TCS/TDS are claimable tax credits, not a loss; they are
   added back). GST liability itself is not deducted from profit.
   Delivered/exchange orders carry product cost; returns/RTO carry only
   packaging + reverse shipping loss (goods come back to stock).
6. Verify deductions: each fee line against the rate card/agreement,
   commission reversed on returns, reverse shipping only where a return
   actually came back. Sum of settlement rows per payout reference
   (NEFT ID / UTR / settlement ID) must equal the bank credit.
7. Non-order charges (ads, storage, penalties, service invoices) are
   kept separate from order rows, in the month they were charged.

CRM implementation note: the Meesho tab keeps its original workbook
formula exactly (Excel parity, verified Dec 2026). Flipkart/Amazon/
Myntra tabs use the research profit formula in point 5, because their
settlement amount is already net of commission/fixed/logistics fees —
subtracting those fees again would double-count them.

---

## 1. Meesho (already live in CRM, verified)

- Reports: Supplier Panel **Orders CSV** (one month) + **Payments file**
  (same month + next month, XLSX/ZIP from panel; CRM takes the CSV
  conversion) + **RM Ads CSV**.
- Match key: **Sub Order No**. Payment rows aggregated per sub order
  (multiple credits/debits per order are normal).
- Payment columns used: Final Settlement Amount, Total Sale Amount,
  Meesho Commission, Fixed Fee, Warehousing Fee, Shipping Charge,
  Return Shipping Charge, TCS, TDS, Claims, Recovery, Live Order Status.
- Status from payments Live Order Status: Delivered / Shipped /
  Exchange / Return / RTO / Cancel; orders with no payment row = Cancel
  (workbook logic); blank status with payment = Recovery.
- Profit: workbook formula (see financial-calculator.ts). Ads cost by
  deduction date. GST input shown separately, not deducted.

## 2. Flipkart

- Reports (Seller Hub):
  - **Orders**: Reports → Request New Report → Fulfilment Reports →
    Orders (same dates as settlement).
  - **Settled Transactions**: Reports → Request New Report → Payment
    Reports → Settled Transactions (also Payments section). Same month
    + next month. File name is a random code; identify by content.
  - Workbook sheets can include Orders, Ads (PLA), Storage & Recall,
    Non Order SPF, TDS, TCS Recovery — non-order sheets are account
    charges, not order rows. **CRM imports the Orders sheet as CSV**;
    ads via the Ads import. Storage/SPF sheets: **UNCONFIRMED** exact
    layout — not imported yet.
- Match key: **Order Item ID** (item level), payout batch = **NEFT ID**.
  Every line saved against Order Item ID + NEFT ID; re-uploaded lines
  must not double-count (CRM row-hash dedupe).
- Settlement row columns: Order ID, Order Item ID, NEFT ID, Payment
  Date, Seller SKU, Quantity, **Sale Amount**, **Refund**, deductions
  printed as negative amounts — Commission Fee, Fixed Fee, Collection
  Fee (COD), Shipping Fee, Reverse Shipping Fee, Taxes (GST on MP
  Fees), TCS, TDS — **Protection Fund (SPF)** credit, and
  **Bank Settlement Value (Rs.)** = row net. Row check: Sale Amount +
  all deduction columns = Bank Settlement Value. Sum per NEFT ID =
  bank credit.
- A returned item usually gets a second row (refund + reverse
  shipping). Status from **Return Type**: Customer Return = Return,
  Logistics Return = RTO.
- Orders report columns: Order ID, Order Item ID, Order Date, SKU/FSN,
  Product, Quantity, Selling Price Per Item / Total Price, Order State.
- Deduction verify: commission vs category rate card (note: zero
  commission below ₹1,000 for eligible sellers since Nov 2025),
  commission reversed on returns, GST on fees = 18% of fee total.
- Profit: net received (sum of Bank Settlement Value) − cost −
  packaging − ads + TCS + TDS.

## 3. Amazon

- Reports (Seller Central):
  - **All Orders**: Reports → Fulfilment → Sales → All Orders (one
    month, tab-delimited .txt). Columns: amazon-order-id, purchase-date,
    order-status, sku, product-name, quantity, item-price, asin.
  - **Payments Transaction report**: Payments → Reports Repository →
    Date Range Reports → Transaction (CSV), 1st of month to today /
    next month. Columns: date/time, settlement id, type
    (Order/Refund/Service Fee/...), order id, sku, quantity,
    product sales, shipping credits, promotional rebates, selling fees,
    fba fees, other transaction fees, other, **total**.
  - **Settlement Report flat file V2** (All Statements): long format,
    one row per price/fee component — settlement-id, transaction-type,
    order-id, sku, quantity-purchased, price-type/price-amount,
    item-related-fee-type/amount, total-amount, posted-date. Must be
    **aggregated by order ID + SKU** into one net figure per order.
  - **Returns report** (seller-fulfilled, XML) and reimbursement/SAFE-T:
    used to check refunded parcels actually came back. **CRM does not
    import the XML returns file yet** — refunds are read from the
    transaction/settlement report (type = Refund). **UNCONFIRMED**
    whether Sir's account needs SAFE-T tracking in CRM.
  - Merchant Tax Report (B2C/B2B) is the GST/invoice truth; settlement
    is the cash truth. CRM reconciliation uses orders + payments.
- Match key: **amazon-order-id + SKU**.
- Deductions: referral fee (commission), closing fee (fixed), Easy
  Ship / FBA fulfilment fees, GST on fees, TCS, TDS, refunds with
  partial fee reversal, reserves held back and released later.
- Settlement cycle 7 or 14 days by account type; first settlement
  ~14 days after registration. Extend download ~15 days either side
  of the month to catch timing gaps.
- Profit: net received (sum of total) − cost − packaging − ads
  + TCS + TDS.

## 4. Myntra (PPMP model — Sir's warehouse PPMP-106485)

- Reports (Partner Portal, partners.myntrainfo.com):
  - **Payments**: one file per payment batch, each with date, amount
    and **UTR** (bank reference). Download the file behind each
    payment. Also monthly **Settled / Unsettled / Non-Order Settlement**
    reports under Payments → Payment Reports; Reconciliations Dashboard
    and Payment Details (line-by-line expected vs settled) for checks.
  - **Orders / Order Flow report** for the order master list (shows
    RTOs and exchanges the payment file hides). Exact Order Flow
    column names: **UNCONFIRMED** — verify from first real download.
- Match key: **Packet ID** (some rows have no packet number — then
  order release number is the only link). One order can be split
  prepaid + postpaid across two payment files; add both shares.
- Payment file rows:
  - **Forward row** (paid order): Customer paid amount − Commission −
    **Total convenience commission** (fixed + pick & pack + payment
    gateway bundle with GST; older files call it **logistics
    commission**) − TCS − TDS − Royalty charges (some brands) =
    **Settled amount**.
  - **Reverse row** (return/exchange): sale taken back, commission and
    taxes returned, **return shipping** charged on top; settled amount
    negative. Forward logistics fees are not returned.
  - **NOD rows**: charges with no order (late packing, ads, M-Direct
    invoices; comment code like M27 = invoice number). SplitNOD rows
    only move money between payments — not a new charge. CRM skips
    NOD rows in order reconciliation; they are **not** in profit yet
    (**UNCONFIRMED** how Sir wants them booked — ads import is the
    current route for ad charges).
- Verify: bank credit = payment total for UTR = sum of settled
  amounts in file; split forward / reverse / NOD sums; commission vs
  agreement; return shipping GST trap (file states 18%, some accounts
  charged 5% — settled amount is the truth).
- Payment timing: roughly 15 days after delivery, tier-dependent;
  daily on weekdays. **UNCONFIRMED** exact cycle for Sir's account.
- Profit: net settled − cost − packaging − ads + TCS + TDS.

## CRM import format summary (what to download for CRM)

| Platform | Orders file | Payments file | Ads file |
|---|---|---|---|
| Meesho | Orders CSV (month) | Payments CSV (month + next) | RM Ads CSV |
| Flipkart | Fulfilment Orders report CSV | Settled Transactions (Orders sheet) CSV, month + next | Flipkart Ads CSV |
| Amazon | All Orders report (.txt/CSV) | Date Range Transaction CSV **or** Settlement flat file | Amazon Ads CSV |
| Myntra | Orders / Order Flow CSV | Payment file per UTR (or monthly Settled report) CSV | Myntra Ads CSV |

CRM import is CSV only: if the panel gives Excel (.xlsx), open it and
Save As CSV (correct sheet) before upload. Column matching is flexible
(exact header first, then guarded substring), duplicate rows are
skipped by hash, and re-uploading overlapping months is safe.

## Sources (read 30 Dec 2026)

- Rishi Ecommerce seller tools index (Meesho/Flipkart/Amazon payment
  reconciliation tools): https://rishiecommerce.com/seller-tools/
- Rishi Meesho Payment Reconciliation tool (orders month + SKU cost +
  payment same/next month): https://rishiecommerce.com/meesho-payment-reconciliation/
- Rishi YouTube: Meesho P/L step by step (summary):
  https://youtubesummary.com/summary/kLSU7oLpsQo
- Rishi YouTube: Amazon Payment Reconciliation orders-wise monthly P&L
  (orders Nov, payments + returns Nov + Dec):
  https://www.youtube.com/watch?v=bPhXpevdCyU
- Rishi YouTube: Flipkart Payment Reconciliations P&L:
  https://www.youtube.com/watch?v=0GF8mSKjMEY
- Flipkart reports/columns: https://nexseller.in/flipkart-payment-reconciliation ,
  https://opsquik.com/payment-reconciliation/flipkart ,
  https://docskyhub.com/guides/flipkart-payment-settlement-report-to-bank ,
  https://www.barmeto.com/blog/flipkart-settlement-report-reconciliation/
- Amazon reports/columns: https://nexseller.in/amazon-payment-reconciliation ,
  https://complylocal.com/blog/amazon-flipkart-payment-reconciliation/ ,
  https://sellercentral.amazon.in/seller-forums/discussions/t/35b7ed81-bf19-4b2e-9abf-a20f13110ee3
- Myntra payment file anatomy: https://robnu.com/guides/myntra-reconciliation ,
  https://businesswaala.com/blog/marketplace-payment-reconciliation ,
  https://base.com/en-IN/blog/myntra-ajio-payment-reconciliation/
- Note: Rishi Flipkart/Amazon tool pages themselves could not be
  fetched (network/403 on 30 Dec 2026); their method was confirmed via
  the tools index, Rishi's YouTube videos, and the independent guides
  above, which describe the same orders + settlement + cost process.
  Myntra is not covered by Rishi tools (Amazon/Flipkart/Meesho only).
