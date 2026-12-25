// Loads the shop directory (data/malta-shops.json) into the database:
//   npx tsx scripts/load-shops.ts            shows what would change, writes nothing
//   npx tsx scripts/load-shops.ts --write    writes it
// Uses .env.local, so --write changes the LIVE project. Run migration 0053 first.
// Safe to run again: branches the coach fixed or hid are left alone, and so are
// the status and contact details of shops that are already there.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { planLoad } from '../src/lib/shops/load';
import type { Database } from '../src/lib/supabase/database.types';

process.loadEnvFile('.env.local');

async function main() {
  const file = JSON.parse(readFileSync('data/malta-shops.json', 'utf8'));
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { shops, branches, kept } = await planLoad(db, file);
  console.log(`${shops.length} new shops, ${branches.length} branches to add or refresh, ${kept} left alone because the coach changed them.`);
  if (!process.argv.includes('--write')) { console.log('Nothing written. Add --write to load them.'); return; }
  for (const [table, rows] of [['shops', shops], ['shop_branches', branches]] as const) {
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = table === 'shops'
        ? await db.from('shops').upsert(shops.slice(i, i + 200), { onConflict: 'id', ignoreDuplicates: true })
        : await db.from('shop_branches').upsert(branches.slice(i, i + 200), { onConflict: 'key' });
      if (error) throw error;
    }
  }
  console.log('Loaded.');
}
main().catch((e) => { console.error(e); process.exit(1); });
