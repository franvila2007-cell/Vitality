'use client';

import { useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { PHOTO_BUCKET, PHOTO_SLOTS, type PhotoSlot } from '@/lib/project2027/config';

export type Photos = Partial<Record<PhotoSlot, File>>;

// Phone photos are big: shrink to 1600px JPEG before upload. Anything the
// browser can't decode (e.g. HEIC outside Safari) goes up as it is.
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

// Uploads the chosen photos straight into the private bucket through one-off
// signed links from the server. Returns their storage paths; throws an Error
// with a plain message the form can show.
export async function uploadPhotos(opts: { kind: 'onboarding' | 'checkin'; submissionId: string; email?: string; photos: Photos }): Promise<string[]> {
  const chosen = PHOTO_SLOTS.filter((s) => opts.photos[s]);
  if (!chosen.length) return [];
  const blobs = await Promise.all(chosen.map((s) => shrink(opts.photos[s]!)));
  let res: Response;
  try {
    res = await fetch('/api/project-2027/photos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: opts.kind, submissionId: opts.submissionId, email: opts.email, files: chosen.map((slot, i) => ({ slot, type: blobs[i].type || 'image/jpeg' })) }),
    });
  } catch {
    throw new Error("We couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "We couldn't upload your photos. Please try again.");
  const storage = createClient().storage.from(PHOTO_BUCKET);
  const paths: string[] = [];
  for (const [i, u] of (data.uploads as { path: string; token: string }[]).entries()) {
    const { error } = await storage.uploadToSignedUrl(u.path, u.token, blobs[i], { contentType: blobs[i].type || 'image/jpeg' });
    if (error) throw new Error("A photo didn't upload. Check your connection and try again.");
    paths.push(u.path);
  }
  return paths;
}

export function PhotoPicker({ photos, onChange }: { photos: Photos; onChange: (p: Photos) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {PHOTO_SLOTS.map((slot) => (
        <PhotoTile key={slot} slot={slot} file={photos[slot]} onChange={(f) => {
          const next = { ...photos };
          if (f) next[slot] = f; else delete next[slot];
          onChange(next);
        }} />
      ))}
    </div>
  );
}

function PhotoTile({ slot, file, onChange }: { slot: PhotoSlot; file?: File; onChange: (f: File | undefined) => void }) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const label = slot[0].toUpperCase() + slot.slice(1);
  return (
    <div>
      <label className={`relative flex aspect-[3/4] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border bg-white transition active:scale-[0.98] ${file ? 'border-brand' : 'border-dashed border-neutral-300 hover:border-neutral-400'}`}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`${label} photo`} className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
            <span className="mt-1.5 text-sm font-medium text-neutral-700">{label}</span>
          </>
        )}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => onChange(e.target.files?.[0] ?? undefined)} />
      </label>
      {file && (
        <button type="button" onClick={() => onChange(undefined)} className="mt-1.5 w-full text-center text-xs text-neutral-500 hover:text-neutral-800">
          {label} · Remove
        </button>
      )}
    </div>
  );
}
