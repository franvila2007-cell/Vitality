'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type CallChoice = 'auto' | 'off' | '1' | '2' | 'on';
type AcademyChoice = 'auto' | 'on' | 'off';

export type AccessInitial = {
  calls: { allowed: boolean; source: 'coach' | 'package' | 'none'; callLimit: number | null; callsLeft: number | null };
  academy: { allowed: boolean; source: 'coach' | 'package' | 'stopped' | 'none' };
};

// What this client can use in the app: the Calls tab (their booking calendar), optionally capped at
// 1 or 2 calls, and the Academy. Both are automatic by default (1-1 coaching clients get them) and
// the coach can set either one for any client. A client who stopped part-way keeps the Academy only.
export default function BookingAccessCard({ clientId, initial }: { clientId: string; initial: AccessInitial }) {
  const [supabase] = useState(() => createClient());
  const [calls, setCalls] = useState(initial.calls);
  const [academy, setAcademy] = useState(initial.academy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const callChoice: CallChoice = calls.source !== 'coach' ? 'auto' : !calls.allowed ? 'off' : calls.callLimit === 1 ? '1' : calls.callLimit === 2 ? '2' : 'on';
  const academyChoice: AcademyChoice = academy.source === 'coach' ? (academy.allowed ? 'on' : 'off') : 'auto';

  // Saves one side without touching the other, then clears the row if nothing is set any more.
  async function save(patch: { allowed?: boolean | null; call_limit?: number | null; call_limit_since?: string | null; academy_allowed?: boolean | null }) {
    setBusy(true); setError(null);
    const { error: err } = await supabase.from('client_booking_access').upsert({ client_id: clientId, ...patch, updated_at: new Date().toISOString() });
    if (!err) {
      const { data: row } = await supabase.from('client_booking_access').select('allowed, academy_allowed, call_limit').eq('client_id', clientId).maybeSingle();
      if (row && row.allowed === null && row.academy_allowed === null && row.call_limit === null) await supabase.from('client_booking_access').delete().eq('client_id', clientId);
    }
    setBusy(false);
    if (err) { setError('Couldn’t save — try again.'); return false; }
    return true;
  }

  async function chooseCalls(c: CallChoice) {
    if (c === callChoice) return;
    const patch = c === 'auto' ? { allowed: null, call_limit: null, call_limit_since: null }
      : c === 'off' ? { allowed: false, call_limit: null, call_limit_since: null }
      : c === 'on' ? { allowed: true, call_limit: null, call_limit_since: null }
      : { allowed: true, call_limit: Number(c), call_limit_since: new Date().toISOString() };
    if (!(await save(patch))) return;
    if (c === 'auto') { window.location.reload(); return; } // back to automatic: the package decides, which a reload re-evaluates
    setCalls({ allowed: c !== 'off', source: 'coach', callLimit: c === '1' || c === '2' ? Number(c) : null, callsLeft: c === '1' || c === '2' ? Number(c) : null });
  }

  async function chooseAcademy(a: AcademyChoice) {
    if (a === academyChoice) return;
    if (!(await save({ academy_allowed: a === 'auto' ? null : a === 'on' }))) return;
    if (a === 'auto') { window.location.reload(); return; }
    setAcademy({ allowed: a === 'on', source: 'coach' });
  }

  const callsNote = calls.source === 'coach'
    ? calls.allowed
      ? calls.callLimit != null ? `${calls.callsLeft ?? calls.callLimit} of ${calls.callLimit} ${calls.callLimit === 1 ? 'call' : 'calls'} left to book (counted from when you set it).` : 'You turned it on — no limit.'
      : 'You turned it off.'
    : calls.allowed ? 'On automatically — they’re a 1-1 coaching client.' : 'Off automatically — not on a 1-1 coaching package (or they stopped).';
  const academyNote = academy.source === 'coach'
    ? academy.allowed ? 'You turned it on.' : 'You turned it off.'
    : academy.source === 'stopped' ? 'On for life — they stopped early but keep the courses.'
    : academy.allowed ? 'On automatically — they’re a 1-1 coaching client.' : 'Off automatically — not on a 1-1 coaching package.';

  return (
    <div className="bg-surface border border-border rounded-2xl p-4 flex flex-col gap-4">
      <div>
        <p className="text-sm font-medium">📞 Calls <span className="font-normal text-neutral-400">· their booking calendar</span></p>
        <Segments
          value={callChoice} disabled={busy} onChange={chooseCalls} label="Calls"
          options={[['auto', 'Automatic'], ['off', 'Off'], ['1', '1 call'], ['2', '2 calls'], ['on', 'Unlimited']]}
        />
        <p className="mt-1.5 text-2xs text-neutral-400">{callsNote}</p>
      </div>
      <div>
        <p className="text-sm font-medium">📚 Academy <span className="font-normal text-neutral-400">· the 24 courses</span></p>
        <Segments value={academyChoice} disabled={busy} onChange={chooseAcademy} label="Academy" options={[['auto', 'Automatic'], ['on', 'On'], ['off', 'Off']]} />
        <p className="mt-1.5 text-2xs text-neutral-400">{academyNote}</p>
      </div>
      {error && <p className="text-xs text-status-bad-text" role="alert">{error}</p>}
    </div>
  );
}

function Segments<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; disabled: boolean; label: string }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map(([k, text]) => (
        <button
          key={k} type="button" disabled={disabled} onClick={() => onChange(k)} aria-pressed={value === k}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${value === k ? 'border-brand bg-brand text-white' : 'border-border text-neutral-600 hover:border-neutral-300'}`}
        >{text}</button>
      ))}
    </div>
  );
}
