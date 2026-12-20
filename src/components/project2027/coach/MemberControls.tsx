'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

// Two small coach-only controls on a member's page. They write with the
// coach's own session (RLS only lets the coach update p2027_members).

export function StatusSelect({ id, status }: { id: string; status: 'active' | 'paused' | 'finished' }) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [error, setError] = useState(false);
  async function change(next: typeof status) {
    const prev = value;
    setValue(next);
    setError(false);
    const { error: err } = await supabase.from('p2027_members').update({ status: next }).eq('id', id);
    if (err) { setValue(prev); setError(true); return; }
    router.refresh();
  }
  return (
    <span className="inline-flex items-center gap-2">
      <select value={value} onChange={(e) => change(e.target.value as typeof status)} aria-label="Member status" className="rounded-lg border border-border bg-white px-2 py-1 text-xs font-medium">
        <option value="active">Active</option>
        <option value="paused">Paused</option>
        <option value="finished">Finished</option>
      </select>
      {error && <span className="text-2xs text-status-bad-text">Couldn&apos;t save</span>}
    </span>
  );
}

export function CallsAttended({ id, value, held }: { id: string; value: number; held: number }) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [n, setN] = useState(String(value));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  async function save() {
    const v = Number(n);
    if (!Number.isInteger(v) || v < 0 || v > 52 || v === value) { setN(String(value)); return; }
    setState('saving');
    const { error } = await supabase.from('p2027_members').update({ calls_attended: v }).eq('id', id);
    if (error) { setState('error'); return; }
    setState('saved');
    router.refresh();
  }
  return (
    <label className="flex items-center gap-2 text-xs text-neutral-600">
      Group calls attended
      <input
        inputMode="numeric" value={n} onChange={(e) => { setN(e.target.value.replace(/\D/g, '')); setState('idle'); }}
        onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className="w-14 rounded-lg border border-border px-2 py-1 text-center text-sm outline-none focus:border-brand"
      />
      <span className="text-neutral-400">of {held} held so far</span>
      {state === 'saving' && <span className="text-neutral-400">Saving…</span>}
      {state === 'saved' && <span className="text-brand-dark">Saved</span>}
      {state === 'error' && <span className="text-status-bad-text">Couldn&apos;t save</span>}
    </label>
  );
}

// Sends the member their Vitality app link again (and makes the account if it's missing).
export function AppInviteButton({ id, hasAccount }: { id: string; hasAccount: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');
  async function send() {
    setState('sending');
    const res = await fetch(`/api/coach/project-2027/${id}/app-invite`, { method: 'POST' }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) { setState('sent'); router.refresh(); return; }
    setMessage(data.note || 'Something went wrong. Try again.');
    setState('error');
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={send} disabled={state === 'sending'} className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-brand-dark hover:bg-brand-light disabled:opacity-50">
        {state === 'sending' ? 'Sending…' : hasAccount ? 'Email the app link again' : 'Create account and email the app link'}
      </button>
      {state === 'sent' && <span className="text-2xs text-brand-dark">Sent</span>}
      {state === 'error' && <span className="text-2xs text-status-bad-text">{message}</span>}
    </span>
  );
}
