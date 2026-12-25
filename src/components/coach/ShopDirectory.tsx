'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { shortDate } from '@/lib/clientPlan/week';
import { STATUSES, type ShopStatus } from '@/lib/shops/directory';
import { TOWNS } from '@/lib/shops/towns';

export type DirectoryShop = { id: string; name: string; kind: string; status: string; live: boolean; website: string | null; online_shop: boolean | null; contact_email: string | null; contact_phone: string | null; contact_note: string | null };
export type DirectoryBranch = { id: string; shop_id: string; name: string; address: string | null; town: string; island: string; lat: number | null; lng: number | null; hours: string | null; sources: string[]; confirmed: boolean; checked_on: string; from_osm: boolean; hidden: boolean; note: string | null };
type Send = (body: object) => Promise<boolean>;

const input = 'min-h-11 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal';
const button = 'min-h-11 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50';
const primary = 'min-h-11 rounded-lg bg-brand text-white px-4 py-2 text-sm font-semibold disabled:opacity-40';
const PAGE = 40;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ħĦ]/g, 'h').toLowerCase();
const site = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`block text-2xs font-medium text-neutral-600 ${wide ? 'sm:col-span-2' : ''}`}>{label}<span className="mt-1 block">{children}</span></label>;
}
/** A small form that sends its named fields, and closes when they're saved. */
function Form({ onSend, onClose, children }: { onSend: (f: FormData) => Promise<boolean>; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); setBusy(true); if (await onSend(new FormData(e.currentTarget))) onClose(); else setBusy(false); };
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 rounded-lg bg-neutral-50 p-3 sm:grid-cols-2">
      {children}
      <div className="flex gap-2 sm:col-span-2"><button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className={button} onClick={onClose}>Cancel</button></div>
    </form>
  );
}

function BranchForm({ shop, branch: b, send, onClose }: { shop: string; branch?: DirectoryBranch; send: Send; onClose: () => void }) {
  return (
    <Form onClose={onClose} onSend={(f) => send({ action: 'branch', shop, id: b?.id, ...Object.fromEntries(f), confirmed: f.has('confirmed') })}>
      <Field label="Branch name"><input name="name" required maxLength={120} defaultValue={b?.name} className={input} /></Field>
      <Field label="Town"><select name="town" required defaultValue={b?.town ?? ''} className={input}><option value="" disabled>Choose</option>{(['Malta', 'Gozo'] as const).map((i) => <optgroup key={i} label={i}>{TOWNS[i].map((t) => <option key={t}>{t}</option>)}</optgroup>)}</select></Field>
      <Field label="Address" wide><input name="address" maxLength={200} defaultValue={b?.address ?? ''} className={input} /></Field>
      <Field label="Opening hours"><input name="hours" maxLength={300} defaultValue={b?.hours ?? ''} placeholder="Mo-Sa 07:00-19:00; Su 08:00-12:00" className={input} /></Field>
      <Field label="Map position"><input name="place" defaultValue={b?.lat != null ? `${b.lat}, ${b.lng}` : ''} placeholder="35.8989, 14.5146" className={input} /></Field>
      <Field label="Note" wide><input name="note" maxLength={500} defaultValue={b?.note ?? ''} className={input} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="confirmed" defaultChecked={b?.confirmed} />I&rsquo;ve checked this branch is right</label>
    </Form>
  );
}

function Branch({ b, send }: { b: DirectoryBranch; send: Send }) {
  const [edit, setEdit] = useState(false);
  return (
    <li className="py-3">
      <div className={`flex flex-wrap items-start gap-x-3 gap-y-2 ${b.hidden ? 'opacity-55' : ''}`}>
        <div className="min-w-0 flex-1 basis-56 text-sm">
          <p className="font-medium">{b.name} <span className="font-normal text-neutral-500">{b.town}, {b.island}</span></p>
          {b.address && <p className="text-2xs text-neutral-600">{b.address}</p>}
          <p className="text-2xs text-neutral-600">{b.hours ?? 'Opening hours not known'}</p>
          {b.note && <p className="text-2xs text-neutral-600">{b.note}</p>}
          <p className="mt-1 text-2xs text-neutral-500">
            {b.hidden && <b>Hidden. </b>}
            <span className={b.confirmed ? '' : 'font-semibold text-status-warn-text'}>{b.confirmed ? 'Confirmed' : 'Not confirmed'}</span>, checked {shortDate(b.checked_on)}
            {b.sources.map((s) => <span key={s}> · <a href={s} target="_blank" rel="noreferrer" className="underline">{site(s)}</a></span>)}
            {b.lat != null && <> · <a href={`https://www.openstreetmap.org/?mlat=${b.lat}&mlon=${b.lng}#map=18/${b.lat}/${b.lng}`} target="_blank" rel="noreferrer" className="underline">Map</a></>}
          </p>
        </div>
        <div className="flex gap-2">
          <button className={button} onClick={() => setEdit(!edit)} aria-expanded={edit}>Fix</button>
          <button className={button} onClick={() => send({ action: 'hide', id: b.id, hidden: !b.hidden })}>{b.hidden ? 'Show' : 'Hide'}</button>
        </div>
      </div>
      {edit && <BranchForm shop={b.shop_id} branch={b} send={send} onClose={() => setEdit(false)} />}
    </li>
  );
}

function Shop({ shop: s, branches, total, send }: { shop: DirectoryShop; branches: DirectoryBranch[]; total: number; send: Send }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<'details' | 'branch' | null>(null);
  const towns = [...new Set(branches.map((b) => b.town))];
  return (
    <li className="rounded-xl border border-border bg-surface px-4 py-3">
      <button className="flex min-h-11 w-full items-center gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{s.name}</span>
          <span className="block text-2xs text-neutral-500">{s.kind === 'minimarket' ? 'Mini market' : 'Supermarket'} · {branches.length === total ? '' : `${branches.length} of `}{total} {total === 1 ? 'branch' : 'branches'}{towns.length > 0 && ` · ${towns.slice(0, 3).join(', ')}${towns.length > 3 ? ` and ${towns.length - 3} more` : ''}`}</span>
        </span>
        <span className={`rounded-full px-2.5 py-1 text-2xs font-semibold ${s.live || s.status === 'agreed' ? 'bg-brand text-white' : 'bg-neutral-100 text-neutral-700'}`}>{s.live ? 'Live' : STATUSES[s.status as ShopStatus]}</span>
      </button>
      {open && (
        <div className="mt-3 border-t border-border pt-3 text-sm">
          <p className="text-2xs text-neutral-600">
            {s.website ? <a href={s.website} target="_blank" rel="noreferrer" className="underline">{site(s.website)}</a> : 'No website found'} · Online shop: {s.online_shop === null ? 'not known' : s.online_shop ? 'yes' : 'no'}
            {s.contact_email && <> · {s.contact_email}</>}{s.contact_phone && <> · {s.contact_phone}</>}
          </p>
          {s.contact_note && <p className="mt-1 text-2xs text-neutral-600">{s.contact_note}</p>}
          <div className="mt-2 flex gap-2">
            <button className={button} onClick={() => setForm(form === 'details' ? null : 'details')}>Status and contact</button>
            <button className={button} onClick={() => setForm(form === 'branch' ? null : 'branch')}>Add a branch</button>
          </div>
          {form === 'branch' && <BranchForm shop={s.id} send={send} onClose={() => setForm(null)} />}
          {form === 'details' && (
            <Form onClose={() => setForm(null)} onSend={(f) => send({ action: 'details', shop: s.id, ...Object.fromEntries(f), online: f.get('online') === 'yes' ? true : f.get('online') === 'no' ? false : null })}>
              <Field label="Can we use their prices?"><select name="status" defaultValue={s.status} className={input}>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}{k === 'agreed' ? ' in writing' : ''}</option>)}</select></Field>
              <Field label="Online shop"><select name="online" defaultValue={s.online_shop === null ? '' : s.online_shop ? 'yes' : 'no'} className={input}><option value="">Not known</option><option value="yes">Yes</option><option value="no">No</option></select></Field>
              <Field label="Email"><input name="email" type="email" maxLength={120} defaultValue={s.contact_email ?? ''} className={input} /></Field>
              <Field label="Phone"><input name="phone" maxLength={60} defaultValue={s.contact_phone ?? ''} className={input} /></Field>
              <Field label="Website" wide><input name="website" maxLength={300} defaultValue={s.website ?? ''} placeholder="https://" className={input} /></Field>
              <Field label="Note" wide><input name="note" maxLength={500} defaultValue={s.contact_note ?? ''} className={input} /></Field>
            </Form>
          )}
          <ul className="mt-2 divide-y divide-border">{branches.map((b) => <Branch key={b.id} b={b} send={send} />)}</ul>
        </div>
      )}
    </li>
  );
}

const SHOW = { all: 'All branches', unconfirmed: 'Not confirmed', hidden: 'Hidden' } as const;

export default function ShopDirectory({ shops, branches }: { shops: DirectoryShop[]; branches: DirectoryBranch[] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [town, setTown] = useState('');
  const [status, setStatus] = useState('');
  const [show, setShow] = useState<keyof typeof SHOW>('all');
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);
  const send: Send = async (body) => {
    setError(null);
    const res = await fetch('/api/coach/shops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (!res?.ok) { setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t save. Try again.'); return false; }
    router.refresh();
    return true;
  };
  const list = useMemo(() => {
    const q = plain(search.trim());
    const by = new Map<string, DirectoryBranch[]>();
    for (const b of branches) by.set(b.shop_id, [...(by.get(b.shop_id) ?? []), b]);
    return shops.map((s) => {
      const all = by.get(s.id) ?? [];
      const named = plain(s.name).includes(q);
      const found = all.filter((b) => (show === 'hidden' ? b.hidden : !b.hidden) && (show !== 'unconfirmed' || !b.confirmed) && (!town || b.town === town || b.island === town) && (named || plain(`${b.name} ${b.town} ${b.address ?? ''}`).includes(q)));
      return { shop: s, found, total: all.filter((b) => !b.hidden).length, empty: !all.length && named && !town && show === 'all' };
    }).filter((x) => (x.found.length || x.empty) && (!status || (status === 'live' ? x.shop.live : x.shop.status === status))).sort((a, b) => b.total - a.total || a.shop.name.localeCompare(b.shop.name));
  }, [shops, branches, search, town, status, show]);
  const open = branches.filter((b) => !b.hidden);
  const found = list.reduce((n, x) => n + x.found.length, 0);
  const pick = <T extends string>(set: (v: T) => void) => (e: { target: { value: string } }) => { set(e.target.value as T); setLimit(PAGE); };
  return (
    <>
      {error && <p role="alert" className="sticky top-2 z-10 mb-3 rounded-lg bg-status-bad-bg px-3 py-2 text-sm text-status-bad-text">{error}</p>}
      <p className="mb-3 text-sm"><b>{open.length}</b> branches: {open.filter((b) => b.island === 'Malta').length} in Malta and {open.filter((b) => b.island === 'Gozo').length} in Gozo. <b>{open.filter((b) => !b.confirmed).length}</b> aren&rsquo;t confirmed yet.</p>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <input type="search" aria-label="Search shops" placeholder="Search a shop or street" value={search} onChange={pick(setSearch)} className={`${input} col-span-2 sm:col-span-1`} />
        <select aria-label="Town" value={town} onChange={pick(setTown)} className={`${input} col-span-2 sm:col-span-1`}><option value="">Every town</option>{(['Malta', 'Gozo'] as const).map((i) => <optgroup key={i} label={i}><option value={i}>All {i}</option>{TOWNS[i].map((t) => <option key={t}>{t}</option>)}</optgroup>)}</select>
        <select aria-label="Status" value={status} onChange={pick(setStatus)} className={input}><option value="">Any status</option>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="live">Live</option></select>
        <select aria-label="Which branches" value={show} onChange={pick((v: keyof typeof SHOW) => setShow(v))} className={input}>{Object.entries(SHOW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <p className="mb-2 text-2xs text-neutral-500" role="status">{found} {found === 1 ? 'branch' : 'branches'} from {list.length} {list.length === 1 ? 'shop' : 'shops'}</p>
      <ul className="flex flex-col gap-2">{list.slice(0, limit).map((x) => <Shop key={x.shop.id} shop={x.shop} branches={x.found} total={x.total} send={send} />)}</ul>
      {list.length > limit && <button className={`${button} mt-3 w-full`} onClick={() => setLimit(limit + PAGE)}>Show more</button>}
      <form className="mt-6 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); if (await send({ action: 'add', name: f.get('name'), kind: f.get('kind') })) { form.reset(); setSearch(String(f.get('name'))); } }}>
        <input name="name" required minLength={2} maxLength={60} aria-label="New shop name" placeholder="A shop we’re missing" className={`${input} min-w-0 flex-1 basis-48`} />
        <select name="kind" aria-label="Kind of shop" className={`${input} w-auto`}><option value="supermarket">Supermarket</option><option value="minimarket">Mini market</option></select>
        <button className={primary}>Add shop</button>
      </form>
    </>
  );
}
