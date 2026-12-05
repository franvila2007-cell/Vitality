'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

type Result = { location: string; plans: number; error?: string };

export function DraftsButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const res = await fetch('/api/meal-plans/drafts', { method: 'POST' });
            const json = (await res.json()) as { results?: Result[]; error?: string };
            if (!res.ok) throw new Error(json.error ?? `Failed (${res.status})`);
            const r = json.results ?? [];
            setMsg(r.length ? r.map((x) => (x.error ? `${x.location}: ${x.error}` : `${x.location}: ${x.plans} plan${x.plans === 1 ? '' : 's'}`)).join(' · ') + ' — check Gmail drafts.' : 'No ticked plans to draft.');
            router.refresh();
          } catch (e) {
            setMsg(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-lg bg-brand text-white px-4 py-2 text-sm font-medium disabled:opacity-40"
      >
        {busy ? 'Making drafts…' : 'Make the drafts now'}
      </button>
      {msg && <p className="text-2xs text-neutral-600 max-w-xs text-right">{msg}</p>}
    </div>
  );
}

const NOTICE: Record<string, { text: string; good: boolean }> = {
  connected: { text: 'Gmail connected ✓ — the Tuesday drafts will be made in this account.', good: true },
  cancelled: { text: 'Gmail wasn’t connected (the Google sign-in was cancelled).', good: false },
  failed: { text: 'Gmail couldn’t be connected — please try again.', good: false },
  'not-configured': { text: 'The Google sign-in keys aren’t set up in Vercel yet.', good: false },
};

export function GmailNotice() {
  const q = useSearchParams().get('gmail');
  const n = q ? NOTICE[q] : null;
  if (!n) return null;
  return <p className={`mb-3 rounded-lg px-3 py-2 text-2xs ${n.good ? 'bg-status-good-bg text-status-good-text' : 'bg-status-bad-bg text-status-bad-text'}`}>{n.text}</p>;
}
