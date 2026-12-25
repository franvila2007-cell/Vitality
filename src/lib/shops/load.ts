// Works out what loading the shop list would write. Server-only; writes nothing itself.
import type { createAdminClient } from '@/lib/supabase/admin';
import type { ListedBranch, ListedShop } from './directory';
import { islandOf } from './towns';

export async function planLoad(db: ReturnType<typeof createAdminClient>, file: { shops: ListedShop[]; branches: ListedBranch[] }) {
  const have = await db.from('shops').select('id');
  if (have.error) throw have.error;
  const edited = await db.from('shop_branches').select('key').eq('edited', true);
  if (edited.error) throw edited.error;
  const known = new Set(have.data.map((s) => s.id));
  const keep = new Set(edited.data.map((b) => b.key));
  const shops = file.shops.filter((s) => !known.has(s.id)).map((s) => ({ id: s.id, name: s.name, kind: s.kind, website: s.website, online_shop: s.onlineShop, contact_email: s.email, contact_phone: s.phone, contact_note: s.contactNote }));
  const listed = file.branches.filter((b) => !keep.has(b.key));
  const branches = listed.map((b) => {
    const island = islandOf(b.town);
    if (!island) throw new Error(`Unknown town "${b.town}" for ${b.key}`);
    return { key: b.key, shop_id: b.shop, name: b.name, address: b.address, town: b.town, island, lat: b.lat, lng: b.lng, hours: b.hours, sources: b.sources, confirmed: b.confirmed, checked_on: b.checked, from_osm: b.osm, hidden: b.hidden, note: b.note, updated_at: new Date().toISOString() };
  });
  return { shops, branches, kept: file.branches.length - listed.length };
}
