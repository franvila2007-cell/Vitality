'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { localDateStr } from '@/lib/date';
import type { CrmBrand, CrmPackage, CrmPaymentPlan } from '@/lib/supabase/database.types';
import { PACKAGE_META } from '@/lib/crm/constants';
import { buildSchedule } from '@/lib/crm/payments';
import { euroExact as euro, shortDate } from '@/lib/crm/format';
import { packageName } from '@/components/crm/CrmPackageEditor';

type Props = {
  contactId: string;
  brand: CrmBrand;
  pkg: CrmPackage;
  isFree: boolean;
  /** what the package is currently worth (what they pay) */
  price: number | null;
  start: string | null;
  plan: CrmPaymentPlan | null;
  method: string | null;
  stoppedOn: string | null;
  stoppedReason: string | null;
  /** the package price before it was cut down when they stopped */
  priceBeforeStop: number | null;
};

// A client who stops part-way through their package. The package is cut down to
// what they actually kept (by default what they've paid so far), the unpaid
// instalments are removed, and they move to Past client — so revenue, the
// overview and the exports all deduct the rest automatically. "Undo" restores
// the full package and its remaining payments.
export default function CrmStopPackage({ contactId, brand, pkg, isFree, price, start, plan, method, stoppedOn, stoppedReason, priceBeforeStop }: Props) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [paid, setPaid] = useState<number | null>(null);
  const [keep, setKeep] = useState('');
  const [date, setDate] = useState(() => localDateStr());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openForm() {
    setOpen(true);
    setError(null);
    const { data } = await supabase.from('crm_payments').select('amount').eq('contact_id', contactId).not('paid_on', 'is', null);
    const sum = Math.round((data || []).reduce((a, p) => a + Number(p.amount), 0) * 100) / 100;
    setPaid(sum);
    setKeep(String(sum));
  }

  const was = price ?? 0;
  const keepN = Number(keep);
  const keepOk = keep.trim() !== '' && Number.isFinite(keepN) && keepN >= 0;

  async function stop() {
    if (!keepOk || busy) { setError('Enter how much of the package to keep, in €.'); return; }
    if (keepN > was + 0.004) { setError("That's more than the package price."); return; }
    if (!date) { setError('Pick the day they stopped.'); return; }
    setBusy(true);
    setError(null);
    const why = reason.trim();
    const { error: upErr } = await supabase.from('crm_contacts').update({
      package_price: keepN, package_list_price: null, price_before_stop: was, stopped_on: date, stopped_reason: why || null, stage: 'past',
    }).eq('id', contactId);
    if (upErr) { setBusy(false); setError("Couldn't save. Try again."); return; }
    // The unpaid instalments no longer apply. If they keep more than they've paid, the difference stays owed.
    await supabase.from('crm_payments').delete().eq('contact_id', contactId).is('paid_on', null);
    const owed = Math.round((keepN - (paid ?? 0)) * 100) / 100;
    if (owed > 0.004) await supabase.from('crm_payments').insert({ contact_id: contactId, amount: owed, due_on: date, method, note: 'Rest owed when they stopped' });
    await supabase.from('crm_activities').insert({
      contact_id: contactId, kind: 'system',
      body: `Stopped early on ${shortDate(date)}: ${packageName(pkg, brand)} · revenue ${euro(was)} → ${euro(keepN)} (−${euro(was - keepN)})${why ? ` · ${why}` : ''}`,
      meta: { stopped: true, was, kept: keepN, stopped_on: date, reason: why || null },
    });
    setBusy(false);
    setOpen(false);
    router.refresh();
  }

  async function undo() {
    if (busy || priceBeforeStop == null) return;
    setBusy(true);
    setError(null);
    const full = priceBeforeStop;
    const { error: upErr } = await supabase.from('crm_contacts').update({
      package_price: full, price_before_stop: null, stopped_on: null, stopped_reason: null, stage: 'won',
    }).eq('id', contactId);
    if (upErr) { setBusy(false); setError("Couldn't undo. Try again."); return; }
    // Bring back the payments still to come, around what's already paid.
    const { data: existing } = await supabase.from('crm_payments').select('amount, paid_on').eq('contact_id', contactId);
    const paidRows = (existing || []).filter((p) => p.paid_on);
    await supabase.from('crm_payments').delete().eq('contact_id', contactId).is('paid_on', null);
    const rows = buildSchedule({
      price: full, plan: plan ?? 'full', months: PACKAGE_META[pkg].months, start: start ?? localDateStr(),
      paidCount: paidRows.length, paidSum: paidRows.reduce((a, p) => a + Number(p.amount), 0),
    }).map((r) => ({ ...r, contact_id: contactId, method }));
    if (rows.length) await supabase.from('crm_payments').insert(rows);
    await supabase.from('crm_activities').insert({ contact_id: contactId, kind: 'system', body: `Stop undone: ${packageName(pkg, brand)} back to ${euro(full)}` });
    setBusy(false);
    router.refresh();
  }

  // Stopping part-way only makes sense for 1-1 coaching (meal plans and the like are one-off).
  if (isFree || PACKAGE_META[pkg].kind !== 'coaching') return null;

  if (stoppedOn) {
    return (
      <div className="rounded-lg bg-[#fdf3e7] px-3 py-2.5 text-xs text-[#8a5a14]">
        <p>
          <b>Stopped early · {shortDate(stoppedOn)}</b>
          {priceBeforeStop != null && price != null && <> · revenue {euro(priceBeforeStop)} → <b>{euro(price)}</b> <span className="opacity-70">(−{euro(priceBeforeStop - price)})</span></>}
          {stoppedReason ? <> · {stoppedReason}</> : null}
        </p>
        {error && <p className="mt-1 text-red-600">{error}</p>}
        <button type="button" onClick={undo} disabled={busy} className="mt-1 font-medium underline disabled:opacity-50">{busy ? 'Undoing…' : 'Undo — they’re back on the full package'}</button>
      </div>
    );
  }

  if (!open) {
    return <button type="button" onClick={openForm} className="self-start text-xs font-medium text-neutral-500 hover:text-neutral-800">⏹ They stopped early…</button>;
  }

  return (
    <div className="rounded-xl border border-border p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">They stopped part-way</p>
        <button type="button" onClick={() => setOpen(false)} className="text-2xs text-neutral-400 hover:text-neutral-700">Cancel</button>
      </div>
      <p className="text-2xs text-neutral-500">The package is cut down to what they keep, their remaining payments are removed, and they move to Past client. The difference comes off your revenue. They keep the 24 Academy courses for life; booking calls is switched off.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-neutral-500">Day they stopped</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-neutral-500">Revenue to keep (€)</span>
          <input inputMode="decimal" value={keep} onChange={(e) => setKeep(e.target.value.replace(',', '.'))} placeholder="e.g. 450" className="rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand" />
        </label>
      </div>
      {paid != null && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-2xs text-neutral-500">Quick:</span>
          <button type="button" onClick={() => setKeep(String(paid))} className={`rounded-full border px-3 py-1 text-xs font-semibold ${keepN === paid ? 'border-brand bg-brand text-white' : 'border-border text-neutral-600 hover:border-neutral-300'}`}>What they paid · {euro(paid)}</button>
          <button type="button" onClick={() => setKeep('0')} className={`rounded-full border px-3 py-1 text-xs font-semibold ${keepN === 0 && keep !== '' ? 'border-brand bg-brand text-white' : 'border-border text-neutral-600 hover:border-neutral-300'}`}>Nothing · €0</button>
        </div>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-2xs text-neutral-500">Reason (optional)</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="e.g. moved abroad, injury, no longer needs it" className="rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand" />
      </label>
      <p className="rounded-lg bg-neutral-50 px-3 py-2 text-2xs text-neutral-600">
        {keepOk
          ? <>Revenue for this client goes from <b>{euro(was)}</b> to <b>{euro(keepN)}</b> — <b>−{euro(Math.max(0, was - keepN))}</b>.{paid != null && keepN > paid + 0.004 ? <> They still owe {euro(keepN - paid)}.</> : null}{paid != null && keepN < paid - 0.004 ? <> They&rsquo;ve paid {euro(paid)}, so {euro(paid - keepN)} is more than you keep — refund it outside the app.</> : null}</>
          : 'Enter how much to keep to see the change.'}
      </p>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button type="button" onClick={stop} disabled={busy || paid == null} className="rounded-lg bg-neutral-900 text-white py-2 text-sm font-medium disabled:opacity-50">{busy ? 'Saving…' : 'Mark as stopped'}</button>
    </div>
  );
}
