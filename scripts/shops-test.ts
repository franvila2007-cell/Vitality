// Tests for the shop directory: npx tsx scripts/shops-test.ts
// Reads data/malta-shops.json; the database is made up and in memory.
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { branchFrom, isWebAddress, shopDetailsFrom, type ListedBranch, type ListedShop } from '../src/lib/shops/directory';
import { planLoad } from '../src/lib/shops/load';
import { islandOf, TOWNS } from '../src/lib/shops/towns';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };

async function main() {
  check('all 68 council areas, none on both islands', TOWNS.Malta.length === 54 && TOWNS.Gozo.length === 14 && new Set([...TOWNS.Malta, ...TOWNS.Gozo]).size === 68);

  // ── what the coach types ────────────────────────────────────────────────
  const branch = (x: object) => branchFrom({ name: 'Test', town: 'Mosta', ...x });
  const ok = (x: object) => typeof branch(x) !== 'string';
  check('the town decides the island', (branch({ town: 'Nadur' }) as { island: string }).island === 'Gozo' && (branch({}) as { island: string }).island === 'Malta');
  check('no name, or a town that doesn’t exist, is refused', !ok({ name: ' ' }) && !ok({ town: 'Rome' }) && !ok({ town: undefined }));
  check('map position: right, empty, wrong country, nonsense', ok({ place: '35.9, 14.4' }) && ok({ place: '' }) && !ok({ place: '41.9, 12.5' }) && !ok({ place: 'near the church' }));
  check('empty fields are saved as not known', (branch({ hours: '  ' }) as { hours: null }).hours === null);
  const shop = (x: object) => typeof shopDetailsFrom({ status: 'asked', ...x });
  check('shop details are checked', shop({}) === 'object' && shop({ status: 'live' }) === 'string' && shop({ website: 'javascript:alert(1)' }) === 'string' && shop({ email: 'hello' }) === 'string');
  check('online shop can stay unknown', (shopDetailsFrom({ status: 'asked', online: '' }) as { online_shop: null }).online_shop === null);

  // ── loading ─────────────────────────────────────────────────────────────
  const B = (key: string, x: Partial<ListedBranch> = {}): ListedBranch => ({ key, shop: 'test', name: key, address: null, town: 'Mosta', lat: null, lng: null, hours: null, sources: [], confirmed: false, checked: '2026-12-25', osm: false, hidden: false, note: null, ...x });
  const T: ListedShop = { id: 'test', name: 'Test', kind: 'supermarket', website: null, onlineShop: null, email: null, phone: null, contactNote: null };
  const db: FakeDb = { shops: [], shop_branches: [] };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  const load = async (branches: ListedBranch[]) => {
    const p = await planLoad(admin, { shops: [T], branches });
    if (p.shops.length) await admin.from('shops').upsert(p.shops, { onConflict: 'id', ignoreDuplicates: true });
    await admin.from('shop_branches').upsert(p.branches, { onConflict: 'key' });
    return p;
  };
  await load([B('one'), B('two')]);
  check('first load adds everything, not asked and not live', db.shops.length === 1 && db.shops[0].status === 'not_asked' && db.shops[0].live === false && db.shop_branches.length === 2);
  db.shops[0].status = 'agreed';
  Object.assign(db.shop_branches[0], { edited: true, name: 'Fixed by the coach', hidden: true });
  const again = await load([B('one'), B('two', { hours: 'Mo-Su 07:00-20:00' }), B('three')]);
  check('loading again keeps the coach’s work and refreshes the rest', again.kept === 1 && db.shop_branches.length === 3 && db.shop_branches[0].name === 'Fixed by the coach' && db.shop_branches[1].hours === 'Mo-Su 07:00-20:00' && db.shops[0].status === 'agreed');
  check('an unknown town stops the load', await planLoad(admin, { shops: [T], branches: [B('x', { town: 'Nowhere' })] }).then(() => false, () => true));

  // ── the real list ───────────────────────────────────────────────────────
  if (existsSync('data/malta-shops.json')) {
    const { shops, branches } = JSON.parse(readFileSync('data/malta-shops.json', 'utf8')) as { shops: ListedShop[]; branches: ListedBranch[] };
    const ids = new Set(shops.map((s) => s.id));
    const wrong = (f: (b: ListedBranch) => boolean) => branches.filter(f).map((b) => b.key);
    check('shop and branch keys are unique, and every branch has a shop', ids.size === shops.length && new Set(branches.map((b) => b.key)).size === branches.length && !wrong((b) => !ids.has(b.shop)).length);
    check('ids fit the database', !shops.some((s) => !/^[a-z0-9-]{2,40}$/.test(s.id) || s.name.length < 2 || s.name.length > 60), shops.filter((s) => !/^[a-z0-9-]{2,40}$/.test(s.id)).map((s) => s.id));
    check('every town is real', !wrong((b) => !islandOf(b.town)).length, wrong((b) => !islandOf(b.town)));
    check('map positions are in Malta and Gozo', !wrong((b) => (b.lat === null) !== (b.lng === null) || (b.lat !== null && !(b.lat > 35.78 && b.lat < 36.09 && b.lng! > 14.17 && b.lng! < 14.59))).length);
    check('nothing in Gozo sits on Malta', !wrong((b) => b.lat !== null && (islandOf(b.town) === 'Gozo') !== (b.lat > 35.995 && b.lng! < 14.345)).length, wrong((b) => b.lat !== null && (islandOf(b.town) === 'Gozo') !== (b.lat > 35.995 && b.lng! < 14.345)));
    const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
    check('every branch has a source; confirmed ones have two different ones', !wrong((b) => !b.sources.length || !b.sources.every(isWebAddress) || (b.confirmed && new Set(b.sources.map(host)).size < 2)).length, wrong((b) => !b.sources.length || !b.sources.every(isWebAddress) || (b.confirmed && new Set(b.sources.map(host)).size < 2)).slice(0, 9));
    check('OpenStreetMap rows are marked', !wrong((b) => b.sources.some((s) => s.includes('openstreetmap')) && !b.osm).length);
    check('nothing comes from Google Maps', !/google\.[a-z.]+\/maps|maps\.google|goo\.gl/.test(JSON.stringify(branches)));
  }
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main();
