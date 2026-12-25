// The shop directory: checks for what the coach types and what the list loads. Pure.
import { islandOf } from './towns';

export const STATUSES = { not_asked: 'Not asked', asked: 'Asked', agreed: 'Agreed' } as const;
export type ShopStatus = keyof typeof STATUSES;

/** One branch as the list file stores it. */
export type ListedBranch = {
  key: string; shop: string; name: string; address: string | null; town: string;
  lat: number | null; lng: number | null; hours: string | null; sources: string[];
  confirmed: boolean; checked: string; osm: boolean; hidden: boolean; note: string | null;
};
export type ListedShop = {
  id: string; name: string; kind: 'supermarket' | 'minimarket'; website: string | null;
  onlineShop: boolean | null; email: string | null; phone: string | null; contactNote: string | null;
};

const text = (v: unknown, max: number) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t ? t.slice(0, max) : null; };
export const isWebAddress = (v: string) => { try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } };

/** What the coach typed about a shop, or what's wrong with it. */
export function shopDetailsFrom(b: Record<string, unknown>) {
  const website = text(b.website, 300);
  const email = text(b.email, 120);
  if (typeof b.status !== 'string' || !(b.status in STATUSES)) return 'Choose a status.';
  if (website && !isWebAddress(website)) return 'The website needs to start with https://';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'That email doesn’t look right.';
  return {
    status: b.status, website, contact_email: email, contact_phone: text(b.phone, 60), contact_note: text(b.note, 500),
    online_shop: typeof b.online === 'boolean' ? b.online : null,
  };
}

/** What the coach typed about a branch, or what's wrong with it. The town decides the island, so the two can't disagree. */
export function branchFrom(b: Record<string, unknown>) {
  const name = text(b.name, 120);
  const island = islandOf(String(b.town ?? ''));
  if (!name) return 'Type the branch’s name.';
  if (!island) return 'Choose a town from the list.';
  const place = String(b.place ?? '').trim();
  const m = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(place);
  const [lat, lng] = m ? [Number(m[1]), Number(m[2])] : [null, null];
  if (place && !m) return 'Write the map position like 35.8989, 14.5146.';
  if (lat !== null && lng !== null && !(lat >= 35.7 && lat <= 36.2 && lng >= 14.1 && lng <= 14.7)) return 'That map position isn’t in Malta or Gozo.';
  return { name, town: String(b.town), island, address: text(b.address, 200), lat, lng, hours: text(b.hours, 300), confirmed: b.confirmed === true, note: text(b.note, 500) };
}
