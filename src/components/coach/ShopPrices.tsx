'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { shortDate } from '@/lib/clientPlan/week';
import { isComplete, readPriceFile, suggested, type PriceRow } from '@/lib/shops/priceFile';

export type ShopRow = { id: string; name: string; live: boolean; priced: number; old: number; checked: string | null };
type Food = { id: string; name: string };
const button = 'rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50';
const primary = 'rounded-lg bg-brand text-white px-4 py-2 text-sm font-semibold disabled:opacity-40';

/** Reads a shop's price list, shows every line, and saves the ones the coach ticks. */
function Import({ shop, foods, onSave, onClose }: { shop: ShopRow; foods: Food[]; onSave: (rows: PriceRow[]) => Promise<boolean>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const read = (t: string) => { const r = readPriceFile(t); setRows(r); setPicked(new Set(suggested(r))); };
  const edit = (line: number, change: Partial<PriceRow>) => setRows((all) => all!.map((r) => (r.line === line ? { ...r, ...change } : r)));
  const chosen = (rows ?? []).filter((r) => picked.has(r.line) && isComplete(r));
  const twice = chosen.length !== new Set(chosen.map((r) => r.foodId)).size;
  const matched = (rows ?? []).filter((r) => r.foodId);

  if (!rows?.length) {
    return (
      <div className="mt-3 border-t border-border pt-3">
        <label className="block text-sm font-medium">Paste the cells from Excel, with the heading row
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className="mt-1 w-full rounded-lg border border-border px-3 py-2 font-mono text-2xs" placeholder={'Product\tPack\tPrice'} />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button className={primary} disabled={!text.trim()} onClick={() => read(text)}>Read it</button>
          <label className={`${button} cursor-pointer`}>Or choose a CSV file
            <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) read(await f.text()); }} />
          </label>
          <button className={button} onClick={onClose}>Cancel</button>
        </div>
        {rows && <p className="mt-2 text-sm text-status-bad-text">I couldn&rsquo;t find a product and a price column. The first row needs headings like Product, Pack and Price.</p>}
      </div>
    );
  }
  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="text-sm"><b>{matched.length}</b> of {rows.length} lines look like foods in our recipes. Ticked ones are certain; check the rest yourself.</p>
      <ul className="mt-2 divide-y divide-border">
        {matched.map((r) => (
          <li key={r.line} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <label className="flex min-w-0 flex-1 basis-56 items-center gap-2">
              <input type="checkbox" checked={picked.has(r.line)} onChange={() => { const n = new Set(picked); if (!n.delete(r.line)) n.add(r.line); setPicked(n); }} />
              <span className="min-w-0 break-words">{r.product}</span>
            </label>
            <select aria-label={`Food for ${r.product}`} value={r.foodId ?? ''} onChange={(e) => edit(r.line, { foodId: e.target.value })} className="max-w-52 rounded border border-border px-1 py-1 text-2xs">
              {foods.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <label className="text-2xs text-neutral-500"><input aria-label={`Grams for ${r.product}`} type="number" min={1} value={r.packG ?? ''} onChange={(e) => edit(r.line, { packG: Math.round(Number(e.target.value)) || null })} className={`w-20 rounded border px-1 py-1 text-right ${r.packG ? 'border-border' : 'border-status-bad'}`} /> g{r.byWeight && ', loose'}</label>
            <span className={`w-16 text-right tabular-nums ${r.cents ? '' : 'text-status-bad-text'}`}>{r.cents ? `€${(r.cents / 100).toFixed(2)}` : 'no price'}</span>
          </li>
        ))}
      </ul>
      {twice && <p className="mt-2 text-sm text-status-bad-text">A food is ticked twice. Keep one product for each food.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={primary} disabled={!chosen.length || twice || busy} onClick={async () => { setBusy(true); if (await onSave(chosen)) onClose(); else setBusy(false); }}>{busy ? 'Saving…' : `Save ${chosen.length} prices for ${shop.name}`}</button>
        <button className={button} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

export default function ShopPrices({ shops, foods, sheet }: { shops: ShopRow[]; foods: Food[]; sheet: string }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const post = async (body: object) => {
    setError(null);
    const res = await fetch('/api/coach/shops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (!res?.ok) { setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t save. Try again.'); return false; }
    router.refresh();
    return true;
  };
  return (
    <>
      {error && <p role="alert" className="mb-3 rounded-lg bg-status-bad-bg px-3 py-2 text-sm text-status-bad-text">{error}</p>}
      <section className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-4">
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-sm font-semibold">The sheet for shops</h2><p className="text-2xs text-neutral-500">All {foods.length} foods our recipes use. The shop fills in its product, pack and price, and sends it back.</p></div>
        <a className={button} download="vitality-price-sheet.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${sheet}`)}`}>Download the sheet</a>
      </section>
      <ul className="flex flex-col gap-3">
        {shops.map((s) => (
          <li key={s.id} className="rounded-xl border border-border bg-surface px-4 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1 basis-48">
                <h2 className="text-base font-semibold">{s.name}</h2>
                <p className="text-2xs text-neutral-500">{s.priced} of {foods.length} foods priced{s.old > 0 && `, ${s.old} too old to show`}{s.checked && `. Last added ${shortDate(s.checked)}`}</p>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.live} onChange={(e) => { if (!e.target.checked || confirm(`Show ${s.name}'s name and prices to your clients? Only do this once ${s.name} has agreed.`)) post({ action: 'live', shop: s.id, live: !s.live }); }} />Clients can see it</label>
              <button className={button} onClick={() => setOpen(open === s.id ? null : s.id)}>Add prices</button>
            </div>
            {open === s.id && <Import shop={s} foods={foods} onClose={() => setOpen(null)} onSave={(rows) => post({ action: 'prices', shop: s.id, rows: rows.map((r) => ({ foodId: r.foodId, product: r.product, packG: r.packG, cents: r.cents, byWeight: r.byWeight })) })} />}
          </li>
        ))}
        {!shops.length && <li className="text-sm text-neutral-400">No shops yet.</li>}
      </ul>
      <form className="mt-4 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await post({ action: 'add', name })) setName(''); }}>
        <input aria-label="Shop name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Shop name" className="min-w-0 flex-1 rounded-lg border border-border px-3 py-2 text-sm" />
        <button className={primary} disabled={name.trim().length < 2}>Add shop</button>
      </form>
    </>
  );
}
