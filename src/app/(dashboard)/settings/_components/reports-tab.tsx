'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const REPORTS = [
  { type: 'payouts', label: 'Payouts Report', desc: 'Account + platform wise settled payouts', dated: true, platform: true, account: true },
  { type: 'expenses', label: 'Expenses Report', desc: 'All business expenses by date', dated: true, platform: false, account: false },
  { type: 'products', label: 'Products Report', desc: 'Listings — account, platform, price, stock, status', dated: false, platform: true, account: true },
  { type: 'sku', label: 'SKU Wise Report', desc: 'Details for every SKU — type, variant, MRP, stock', dated: false, platform: true, account: true },
  { type: 'tasks', label: 'Tasks Report', desc: 'Tasks date + status wise', dated: true, platform: false, account: false },
] as const;

export function ReportsTab() {
  const { toast } = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [accountId, setAccountId] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [productType, setProductType] = useState('all');
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    fetch('/api/accounts').then((r) => r.json()).then((j) => {
      const list = (j.data || []).filter((a: any) => !a.unmapped);
      setAccounts(list);
    }).catch(() => {});
  }, []);

  const params = (type: string, format: string) => {
    const report = REPORTS.find((r) => r.type === type);
    const p = new URLSearchParams({ type, format });
    if (report?.dated && from) p.set('from', from);
    if (report?.dated && to) p.set('to', to);
    if (report?.account && accountId !== 'all') p.set('accountId', accountId);
    if (report?.platform && platform !== 'all') p.set('platform', platform);
    if ((type === 'products' || type === 'sku') && productType !== 'all') p.set('productType', productType);
    // Legacy unclassified listings are opt-in only (default off = the
    // 251 visible bottle/juicer/makhana listings, same as Products UI).
    if ((type === 'products' || type === 'sku') && includeLegacy && productType === 'all') p.set('includeLegacy', '1');
    return p.toString();
  };

  const downloadCsv = (type: string) => {
    window.location.href = `/api/reports/export?${params(type, 'csv')}`;
  };

  const downloadPdf = async (type: string, label: string) => {
    try {
      const res = await fetch(`/api/reports/export?${params(type, 'json')}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Report failed');
      const rows: any[] = data.rows || [];
      const cols = rows.length ? Object.keys(rows[0]) : [];
      const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const esc = (v: any) => String(v ?? '').replace(/</g, '&lt;');
      // Subtitle from the EFFECTIVE scope the export API applied (R-03) —
      // never from local filter fields the report type does not support,
      // so PDF and CSV always describe the same scope.
      const scope = data.scope || {};
      const subtitleParts: string[] = [];
      if (scope.dated) {
        subtitleParts.push(scope.from || scope.to
          ? `${scope.from || 'Start'} to ${scope.to || 'Today'}`
          : 'All Dates');
      }
      if (scope.accountLabel) subtitleParts.push(scope.accountLabel);
      if (scope.platformLabel) subtitleParts.push(scope.platformLabel);
      if (scope.productTypeLabel) subtitleParts.push(scope.productTypeLabel);
      subtitleParts.push(`${scope.rowCount ?? rows.length} rows`);
      const subtitle = subtitleParts.join(' · ');
      // Date cells ISO YYYY-MM-DD (timestamps keep HH:mm), same as CSV.
      const cell = (col: string, v: any) => {
        if (typeof v === 'string') {
          const m = v.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
          if (m) return esc(col.endsWith('_at') ? `${m[1]} ${m[2]}` : m[1]);
        }
        return esc(v);
      };
      const html = `<!doctype html><html><head><title>${label}</title><style>
        body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px;margin:0 0 4px}
        p{color:#555;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}
        th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#111;color:#fff;text-transform:capitalize}
        .total{margin-top:12px;font-weight:bold}</style></head><body>
        <h1>Rehanza — ${label}</h1><p>${esc(subtitle)}</p>
        <table><thead><tr>${cols.map((c) => `<th>${esc(c.replace(/_/g, ' '))}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${cell(c, r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>
        ${total ? `<div class="total">Total Amount: ₹${total.toLocaleString('en-IN')}</div>` : ''}
        <script>window.onload=()=>window.print()</script></body></html>`;
      const w = window.open('', '_blank');
      if (!w) throw new Error('Popup blocked — allow popups and try again');
      w.document.write(html); w.document.close();
    } catch (e: any) {
      toast({ title: 'Could not create the PDF', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reports Download</CardTitle>
        <CardDescription>Apply filters, then download each report separately as CSV or PDF. Date applies to Payouts, Expenses and Tasks. Account and Platform apply to Payouts and Products. Product Type applies to Products and SKU reports.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <label className="space-y-1 text-xs font-bold">From Date<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="space-y-1 text-xs font-bold">To Date<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="space-y-1 text-xs font-bold">Account
            <Select value={accountId} onValueChange={setAccountId}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Both Accounts</SelectItem>
                {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent></Select></label>
          <label className="space-y-1 text-xs font-bold">Platform
            <Select value={platform} onValueChange={setPlatform}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All Platforms</SelectItem>
                {['Meesho', 'Flipkart', 'Amazon', 'Myntra'].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent></Select></label>
          <label className="space-y-1 text-xs font-bold">Product Type
            <Select value={productType} onValueChange={setProductType}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All Types</SelectItem>
                <SelectItem value="bottle">Steel Bottle</SelectItem>
                <SelectItem value="juicer">Manual Hand Juicer</SelectItem>
                <SelectItem value="makhana">Makhana</SelectItem>
              </SelectContent></Select></label>
          <label className="space-y-1 text-xs font-bold">Legacy Listings
            <span className={`flex h-11 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-semibold ${productType !== 'all' ? 'opacity-50' : ''}`}>
              <input
                type="checkbox"
                checked={includeLegacy && productType === 'all'}
                disabled={productType !== 'all'}
                onChange={(e) => setIncludeLegacy(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[#087346]"
                aria-label="Include legacy unclassified listings in Products and SKU reports"
              />
              <span className="truncate">Include legacy</span>
            </span>
            <span className="block text-[11px] font-medium text-muted-foreground">
              Off: visible listings only · On: + old unclassified records (Products/SKU, All Types)
            </span>
          </label>
        </div>
        <div className="space-y-3">
          {REPORTS.map((r) => (
            <div key={r.type} className="flex flex-col gap-3 rounded-3xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-black text-foreground">{r.label}</div>
                <div className="text-sm text-muted-foreground">{r.desc}</div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => downloadCsv(r.type)}><Download className="mr-2 h-4 w-4" /> CSV</Button>
                <Button onClick={() => downloadPdf(r.type, r.label)}><FileText className="mr-2 h-4 w-4" /> PDF</Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
