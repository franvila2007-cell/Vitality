'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { SEEN_EVENT } from '@/lib/project2027/unseen';

// Opening a member's page marks what is on it as seen. Done from the browser,
// not while rendering, so a prefetched page never clears the number. Only the
// rows this page showed are marked: anything sent since stays new.
export function MarkSeen({ memberId, checkinIds }: { memberId: string | null; checkinIds: string[] }) {
  const router = useRouter();
  const ids = checkinIds.join(',');
  useEffect(() => {
    if (!memberId && !ids) return;
    const supabase = createClient();
    const seen_at = new Date().toISOString();
    (async () => {
      const results = await Promise.all([
        memberId ? supabase.from('p2027_members').update({ seen_at }).eq('id', memberId).is('seen_at', null) : null,
        ids ? supabase.from('p2027_checkins').update({ seen_at }).in('id', ids.split(',')).is('seen_at', null) : null,
      ]);
      if (results.some((r) => r?.error)) return; // stays new, tried again next time it's opened
      window.dispatchEvent(new Event(SEEN_EVENT));
      router.refresh();
    })();
  }, [memberId, ids, router]);
  return null;
}

/** "New" label that stays put for this visit, even once the form is marked as seen. */
export function NewChip({ isNew }: { isNew: boolean }) {
  const [show] = useState(isNew);
  return show ? <span className="rounded-full bg-ibf-red px-2 py-0.5 text-3xs font-semibold text-white">New</span> : null;
}
