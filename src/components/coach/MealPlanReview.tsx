'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { waLink } from '@/lib/crm/constants';
import type { PhotoOption } from '@/lib/mealPlan/photos';
import type { Issue } from '@/lib/mealPlan/validate';

export type ReviewRecipe = {
  name: string;
  slot: string;
  ingredients: string;
  method: string;
  macros: string;
  fits: boolean;
  photo: string | null;
  options: PhotoOption[];
  problems: Issue[];
};

/**
 * Phone photos are often 3–10 MB (and over the server's 4.5 MB upload limit).
 * Shrinks to at most 1600 px as a JPEG (a few hundred KB) before sending.
 * Falls back to the original if the browser can't read it (e.g. HEIC in Chrome).
 */
async function shrinkForUpload(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/** What WhatsApp opens with. Nothing is sent until the coach presses send there. */
const planMessage = (name: string, url: string) => `Hi ${name}, your Vitality meal plan is ready.\n\n${url}\n\nThis is your private link, so please keep it to yourself. Open it, tap "Open my plan", and keep it on your home screen like an app. Any question, just write to me here.`;

const LOCATION_BADGE: Record<string, string> = { Sliema: 'bg-[#e6f4fb] text-[#2a8fbf] border-[#2a8fbf]/20', Mriehel: 'bg-ibf-red-light text-ibf-red border-ibf-red/20' };

// The coach's one-page check of a meal plan: every recipe with its photo and
// a green or red mark, the tools to fix anything, and the tick that puts the
// plan in the next Tuesday draft.
export default function MealPlanReview(props: {
  planId: string;
  requestId: string;
  name: string;
  location: string | null;
  added: string;
  summary: string;
  exclusions: string;
  flags: string[];
  issues: Issue[];
  blockerCount: number;
  approvedAt: string | null;
  draftedAt: string | null;
  recipes: ReviewRecipe[];
  /** A Vitality client: they get a private page, not a PDF through the gym */
  ownPage: boolean;
  /** For the WhatsApp message with their link; the coach presses send */
  phone: string | null;
  firstName: string;
  /** Recipes they made from My kitchen, newest first */
  kitchen: string[];
  /** The client's private page, while its link is on */
  link: { path: string; url: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function act(key: string, body: object | FormData) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(`/api/coach/meal-plans/plan/${props.planId}`, body instanceof FormData
        ? { method: 'POST', body }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status})`);
      router.refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const slots = [...new Set(props.recipes.map((r) => r.slot))];
  const redCards = props.recipes.filter((r) => !r.photo || r.problems.some((p) => p.level === 'blocker')).length;
  const missingPhotos = props.recipes.filter((r) => !r.photo).length;
  const locked = !!props.draftedAt;
  const inbox = props.ownPage ? '/coach/v-plans' : '/coach/meal-plans';

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 page-fade-in">
      <Link href={inbox} className="text-2xs text-neutral-500 hover:underline">← {props.ownPage ? 'V Plans' : 'Meal plans'}</Link>

      <div className="mt-2 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-h1 font-semibold flex items-center gap-2">
            {props.name}
            {props.location && <span className={`text-3xs font-medium uppercase tracking-wide rounded-full border px-2 py-0.5 ${LOCATION_BADGE[props.location] ?? ''}`}>{props.location}</span>}
          </h1>
          <p className="text-2xs text-neutral-500">Form sent {props.added}</p>
          <p className="text-sm text-neutral-700 mt-1">{props.summary}</p>
          {props.exclusions && <p className="text-2xs text-neutral-500 mt-0.5">{props.exclusions}</p>}
        </div>
        {!props.draftedAt && (
          <button
            onClick={async () => {
              if (!confirm(`Throw this plan away and make a completely new one for ${props.name}? It takes a few minutes; you'll get the usual email when it's ready.`)) return;
              if (await act('redo', { action: 'redo' })) router.push(inbox);
            }}
            disabled={!!busy}
            className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
          >{busy === 'redo' ? 'Starting…' : '↻ Redo plan'}</button>
        )}
        {!props.ownPage && <a href={`/api/coach/meal-plans/plan/${props.planId}/pdf`} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50">Preview PDF ↗</a>}
      </div>

      {/* The tick */}
      <div className={`mt-4 rounded-xl border px-4 py-3 flex flex-wrap items-center gap-3 ${props.draftedAt ? 'bg-status-good-bg border-status-good/30' : props.approvedAt ? 'bg-brand-light border-brand/30' : props.blockerCount ? 'bg-status-bad-bg border-status-bad/30' : 'bg-surface border-border'}`}>
        <div className="min-w-0 flex-1 text-sm">
          {props.draftedAt
            ? <><span className="font-semibold text-status-good-text">✓ In the Gmail draft</span> <span className="text-neutral-600">({props.draftedAt}) — open Gmail and press send.</span></>
            : props.approvedAt
              ? <><span className="font-semibold text-brand-dark">✓ Ticked {props.approvedAt}</span> <span className="text-neutral-600">{props.ownPage ? '— send them their link below.' : '— goes into Tuesday’s draft to the gym.'}</span></>
              : props.blockerCount
                ? <><span className="font-semibold text-status-bad-text">{redCards || props.blockerCount} thing{(redCards || props.blockerCount) === 1 ? '' : 's'} to fix</span> <span className="text-neutral-600">before you can tick this plan.</span></>
                : <><span className="font-semibold">All checks passed.</span> <span className="text-neutral-600">Look over the recipes and photos, then tick it.</span></>}
        </div>
        {!props.draftedAt && (props.approvedAt
          ? <button onClick={() => act('unapprove', { action: 'unapprove' })} disabled={!!busy} className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium disabled:opacity-50">{busy === 'unapprove' ? 'Removing…' : 'Undo tick'}</button>
          : <button onClick={() => act('approve', { action: 'approve' })} disabled={!!busy || props.blockerCount > 0} className="rounded-lg bg-brand text-white px-5 py-2 text-sm font-semibold disabled:opacity-40">{busy === 'approve' ? (props.ownPage ? 'Approving…' : 'Making the PDF…') : '✓ Approve plan'}</button>)}
      </div>

      {/* The client's own page */}
      {props.ownPage && (props.link || props.approvedAt) && (
        <div className="mt-3 rounded-xl border border-border bg-surface px-4 py-3 flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-56 text-sm">
            <span className="font-semibold">{props.link ? 'Client’s private page' : 'The client’s link is off'}</span>
            <p className="text-2xs text-neutral-500">
              {!props.link
                ? 'Turn it on to get a new link. Any old link stays closed.'
                : !props.approvedAt || props.blockerCount > 0
                  ? 'Closed for the client until this plan is approved and passes its checks.'
                  : 'Send them this link. It works on any phone, with no password.'}
            </p>
          </div>
          {props.link
            ? <>
                <a href={props.link.path} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50">Open plan ↗</a>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(props.link!.url);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2500);
                    } catch { window.prompt('Copy this link:', props.link!.url); }
                  }}
                  className="rounded-lg bg-brand text-white px-4 py-2 text-sm font-semibold"
                >{copied ? '✓ Copied' : 'Copy link'}</button>
                {props.phone && props.approvedAt && props.blockerCount === 0 && (
                  <a
                    href={`${waLink(props.phone)}?text=${encodeURIComponent(planMessage(props.firstName, props.link.url))}`} target="_blank" rel="noreferrer"
                    className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-neutral-50"
                  >WhatsApp it ↗</a>
                )}
                <button
                  onClick={() => { if (confirm(`Turn off ${props.name}'s link? It stops working straight away. You can make a new link later; this one won't work again.`)) act('link', { action: 'link_off' }); }}
                  disabled={!!busy}
                  className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-status-bad-text hover:bg-neutral-50 disabled:opacity-50"
                >{busy === 'link' ? 'Turning off…' : 'Turn link off'}</button>
              </>
            : <button onClick={() => act('link', { action: 'link_on' })} disabled={!!busy} className="rounded-lg bg-brand text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy === 'link' ? 'Making it…' : 'Turn link on'}</button>}
        </div>
      )}

      {props.kitchen.length > 0 && (
        <details className="mt-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Made from their kitchen ({props.kitchen.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 text-2xs text-neutral-600">{props.kitchen.map((k, i) => <li key={i}>{k}</li>)}</ul>
        </details>
      )}

      {error && <p className="mt-3 rounded-lg bg-status-bad-bg px-3 py-2 text-sm text-status-bad-text">{error}</p>}

      {(props.flags.length > 0 || props.issues.length > 0) && (
        <ul className="mt-3 flex flex-col gap-1">
          {props.flags.map((f) => <li key={f} className="text-2xs rounded-lg bg-status-warn-bg text-status-warn-text px-3 py-1.5">⚑ {f}</li>)}
          {props.issues.map((i) => <li key={i.message} className={`text-2xs rounded-lg px-3 py-1.5 ${i.level === 'blocker' ? 'bg-status-bad-bg text-status-bad-text' : 'bg-status-warn-bg text-status-warn-text'}`}>{i.level === 'blocker' ? '✕' : '!'} {i.message}</li>)}
        </ul>
      )}

      {missingPhotos > 0 && !locked && (
        <div className="mt-3 rounded-lg border border-border bg-surface px-3 py-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="flex-1 min-w-0">{missingPhotos} recipe{missingPhotos === 1 ? ' has' : 's have'} no photo yet. The app can look again and use the closest match.</span>
          <button onClick={() => act('refind', { action: 'refind' })} disabled={!!busy} className="rounded-lg bg-brand text-white px-4 py-1.5 text-sm font-semibold disabled:opacity-50">{busy === 'refind' ? 'Looking… (up to 2 min)' : 'Find photos again'}</button>
        </div>
      )}

      {slots.map((slot) => (
        <section key={slot} className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500 mb-2">{slot}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {props.recipes.filter((r) => r.slot === slot).map((r) => (
              <RecipeCard key={r.name} r={r} busy={busy} locked={locked} act={act} />
            ))}
          </div>
        </section>
      ))}

      <p className="mt-8 text-2xs text-neutral-400">
        Photos you approve are remembered for that dish; photos you replace are never used for it again.{' '}
        <Link href={`/coach/meal-plans/test/${props.requestId}`} className="hover:underline">Build details</Link>
      </p>
    </div>
  );
}

function RecipeCard({ r, busy, locked, act }: { r: ReviewRecipe; busy: string | null; locked: boolean; act: (key: string, body: object | FormData) => Promise<boolean> }) {
  const [panel, setPanel] = useState<'none' | 'photo' | 'edit'>('none');
  const [name, setName] = useState(r.name);
  const [method, setMethod] = useState(r.method);
  // The uploaded photo, shown straight away while it saves (until the page has the stored one).
  const [local, setLocal] = useState<{ src: string; over: string | null } | null>(null);
  const shown = local && local.over === r.photo ? local.src : r.photo;
  const bad = !r.photo || r.problems.some((p) => p.level === 'blocker');
  const ok = !bad && r.problems.length === 0;
  const tone = bad ? 'bad' : ok ? 'good' : 'warn';
  const key = (what: string) => `${what}:${r.name}`;
  const working = busy?.endsWith(`:${r.name}`);

  return (
    <div className={`rounded-xl border bg-surface overflow-hidden ${tone === 'bad' ? 'border-status-bad/50' : tone === 'warn' ? 'border-status-warn/50' : 'border-border'}`}>
      <div className="flex gap-3 p-3">
        <div className="relative w-32 h-24 shrink-0 rounded-lg overflow-hidden bg-neutral-100">
          {shown
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={shown} alt={r.name} className="w-full h-full object-cover" />
            : <div className="w-full h-full grid place-items-center border-2 border-dashed border-status-bad/60 text-2xs font-semibold text-status-bad-text text-center px-2">No photo yet</div>}
          <span className={`absolute top-1 left-1 w-5 h-5 rounded-full grid place-items-center text-[11px] font-bold text-white ${tone === 'good' ? 'bg-status-good' : tone === 'warn' ? 'bg-status-warn' : 'bg-status-bad'}`}>{ok ? '✓' : '!'}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold leading-snug">{r.name}</div>
          <div className="text-2xs font-medium text-neutral-600 mt-0.5">{r.macros}</div>
          <p className="text-2xs text-neutral-500 mt-1 leading-relaxed">{r.ingredients}. {r.method}</p>
        </div>
      </div>
      {r.problems.length > 0 && <ul className="px-3 pb-2">{r.problems.map((p) => <li key={p.message} className={`text-2xs ${p.level === 'blocker' ? 'text-status-bad-text' : 'text-status-warn-text'}`}>{p.level === 'blocker' ? '✕' : '!'} {p.message}</li>)}</ul>}

      {!locked && (
        <div className="flex border-t border-border text-2xs font-medium">
          <button onClick={() => setPanel(panel === 'photo' ? 'none' : 'photo')} disabled={!!busy} className={`flex-1 py-2 hover:bg-neutral-50 disabled:opacity-50 ${!r.photo ? 'text-status-bad-text' : ''}`}>{r.photo ? 'Change photo' : 'Pick a photo'}</button>
          <button onClick={() => { if (confirm(`Replace "${r.name}" with a new recipe for the same meal?`)) act(key('recipe'), { action: 'recipe', recipe: r.name }); }} disabled={!!busy} className="flex-1 py-2 border-l border-border hover:bg-neutral-50 disabled:opacity-50">{busy === key('recipe') ? 'Writing a new one…' : 'New recipe'}</button>
          <button onClick={() => setPanel(panel === 'edit' ? 'none' : 'edit')} disabled={!!busy} className="flex-1 py-2 border-l border-border hover:bg-neutral-50 disabled:opacity-50">Edit text</button>
        </div>
      )}

      {panel === 'photo' && (
        <div className="border-t border-border p-3 bg-neutral-50">
          {r.options.length > 0
            ? <>
                <p className="text-2xs text-neutral-500 mb-2">Tap the photo that shows this dish:</p>
                <div className="grid grid-cols-4 gap-2">
                  {r.options.map((o) => (
                    <button key={`${o.source}${o.id}`} disabled={!!busy} onClick={async () => { if (await act(key('photo'), { action: 'photo', recipe: r.name, option: o })) setPanel('none'); }} className="aspect-[4/3] rounded-md overflow-hidden ring-brand hover:ring-2 disabled:opacity-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={o.source === 'pixabay' ? `/api/coach/meal-plans/photo/pixabay/${encodeURIComponent(o.id)}` : o.preview} loading="lazy" alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </>
            : <p className="text-2xs text-neutral-500 mb-1">No other stock photos found for this dish.</p>}
          <label className="mt-3 flex items-center gap-2 text-2xs font-medium text-brand-dark cursor-pointer">
            <input type="file" accept="image/*" className="hidden" disabled={!!busy} onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setPanel('none');
              const small = await shrinkForUpload(file);
              setLocal({ src: URL.createObjectURL(small), over: r.photo });
              const fd = new FormData();
              fd.set('recipe', r.name);
              fd.set('file', small, 'photo.jpg');
              if (!(await act(key('photo'), fd))) { setLocal(null); setPanel('photo'); }
            }} />
            ⬆ Upload your own photo
          </label>
          {busy === key('photo') && <p className="text-2xs text-neutral-500 mt-2">Saving…</p>}
        </div>
      )}

      {panel === 'edit' && (
        <div className="border-t border-border p-3 bg-neutral-50 flex flex-col gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-border px-2 py-1.5 text-sm" />
          <textarea value={method} onChange={(e) => setMethod(e.target.value)} rows={3} className="rounded-lg border border-border px-2 py-1.5 text-2xs" />
          <p className="text-3xs text-neutral-400">Ingredient amounts and macros stay as calculated. To change those, use “New recipe”.</p>
          <div className="flex gap-2">
            <button disabled={!!busy} onClick={async () => { if (await act(key('text'), { action: 'text', recipe: r.name, name, method })) setPanel('none'); }} className="rounded-lg bg-brand text-white px-3 py-1.5 text-2xs font-medium disabled:opacity-50">{busy === key('text') ? 'Saving…' : 'Save'}</button>
            <button onClick={() => { setName(r.name); setMethod(r.method); setPanel('none'); }} className="rounded-lg border border-border px-3 py-1.5 text-2xs">Cancel</button>
          </div>
        </div>
      )}
      {working && busy !== key('recipe') && panel === 'none' && <p className="px-3 pb-2 text-2xs text-neutral-500">{busy === key('photo') ? 'Saving photo…' : 'Working…'}</p>}
    </div>
  );
}
