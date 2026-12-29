// A tiny in-memory stand-in for the database, so the client plan page can be
// tested with the real supabase-js client and never touch live data. Covers
// only the requests that code makes; anything else throws.
type Row = Record<string, unknown>;
export type FakeDb = Record<string, Row[]>;

const KEYS: Record<string, string[]> = { meal_plan_links: ['id'], meal_plan_client_meals: ['link_id', 'day', 'slot'], meal_plans: ['id'], meal_plan_requests: ['id'], profiles: ['id'], meal_plan_kitchen_runs: ['id'], meal_plan_shopping: ['link_id', 'week', 'ingredient_id'], meal_plan_progress: ['link_id', 'day'], meal_plan_training: ['link_id', 'day', 'kind'], shops: ['id'], shop_products: ['shop_id', 'ingredient_id', 'name'], shop_branches: ['id'], food_costs: ['ingredient_id'] };
const DEFAULTS: Record<string, () => Row> = {
  meal_plan_links: () => ({ id: crypto.randomUUID(), enabled: true, training: null, first_opened_at: null, last_opened_at: null, kitchen: {}, shop_id: null, town: null, budget: null, budget_euro: null, cooking: null, brands: {}, cook_time: null, goal_kg: null, reads: {}, routines: [], ratings: {} }),
  meal_plan_kitchen_runs: () => ({ status: 'making', recipes: [], photos: {}, usage: [], asked: {}, created_at: new Date().toISOString() }),
  meal_plan_shopping: () => ({ bought: true, paid_cents: null }),
  shops: () => ({ live: false, kind: 'supermarket', status: 'not_asked', website: null, online_shop: null, contact_email: null, contact_phone: null, contact_note: null }),
  shop_branches: () => ({ id: crypto.randomUUID(), address: null, lat: null, lng: null, hours: null, sources: [], confirmed: false, from_osm: false, hidden: false, note: null, edited: false }),
  meal_plan_client_meals: () => ({ choice: null, choice_plan_id: null, eaten: false, other: null, other_note: null, other_kcal: null, had: null, out_order: null, water: null }),
  meal_plan_training: () => ({ minutes: null, lifts: [], details: {} }),
};
const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function matches(row: Row, col: string, test: string): boolean {
  const not = test.startsWith('not.');
  const [, op, value] = /^(\w+)\.([^]*)$/.exec(not ? test.slice(4) : test)!;
  const v = row[col] ?? null;
  const hit = op === 'eq' ? String(v) === value
    : op === 'is' && value === 'null' ? v === null
    : op === 'gte' ? v !== null && String(v) >= value
    : op === 'lte' ? v !== null && String(v) <= value
    : op === 'gt' ? v !== null && (typeof v === 'number' ? v > Number(value) : String(v) > value)
    : op === 'lt' ? v !== null && String(v) < value
    : op === 'in' ? value.slice(1, -1).split(',').includes(String(v))
    : (() => { throw new Error(`fake db: filter ${test}`); })();
  return not ? !hit : hit;
}

export function handle(db: FakeDb, req: { method: string; url: string; headers: Headers; body: string | null }): Response {
  const url = new URL(req.url);
  const table = url.pathname.replace('/rest/v1/', '');
  const rows = db[table];
  if (!rows) return json({ code: 'PGRST205', message: `no table ${table}` }, 404);
  const p = url.searchParams;
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
  const found = rows.filter((r) => [...p].every(([k, v]) => reserved.has(k) || matches(r, k, v)));
  const prefer = req.headers.get('prefer') ?? '';

  if (req.method === 'GET') {
    const [col, dir] = (p.get('order') ?? '').split('.');
    if (col) found.sort((a, b) => (typeof a[col] === 'number' ? Number(a[col]) - Number(b[col]) : String(a[col]).localeCompare(String(b[col]))) * (dir === 'desc' ? -1 : 1));
    const cols = (p.get('select') ?? '*').split(',').map((c) => c.trim());
    const from = Number(p.get('offset') ?? 0);
    const out = found.slice(from, from + Number(p.get('limit') ?? found.length)).map((r) => (cols[0] === '*' ? r : Object.fromEntries(cols.map((c) => [c, r[c] ?? null]))));
    if (!(req.headers.get('accept') ?? '').includes('vnd.pgrst.object')) return json(out);
    return out.length === 1 ? json(out[0]) : json({ code: 'PGRST116', message: 'not one row' }, 406);
  }
  if (req.method === 'PATCH') {
    found.forEach((r) => Object.assign(r, JSON.parse(req.body!)));
    return json(null, 204);
  }
  if (req.method === 'POST') {
    const sent = JSON.parse(req.body!) as Row | Row[];
    for (const row of Array.isArray(sent) ? sent : [sent]) {
      const on = p.get('on_conflict')?.split(',') ?? KEYS[table];
      const old = rows.find((r) => on.every((k) => r[k] === row[k] && row[k] !== undefined));
      // The one partial unique index: a client has one unfinished kitchen run per meal at a time.
      const busy = table === 'meal_plan_kitchen_runs' && rows.some((r) => r.link_id === row.link_id && r.slot === row.slot && r.status === 'making');
      if (busy) return json({ code: '23505', message: 'duplicate key' }, 409);
      if (!old) rows.push({ ...DEFAULTS[table]?.(), ...row });
      else if (prefer.includes('merge-duplicates')) Object.assign(old, row);
      else if (!prefer.includes('ignore-duplicates')) return json({ code: '23505', message: 'duplicate key' }, 409);
    }
    return json(null, 201);
  }
  if (req.method === 'DELETE') {
    db[table].splice(0, rows.length, ...rows.filter((r) => !found.includes(r)));
    return json(null, 204);
  }
  throw new Error(`fake db: ${req.method}`);
}

/** A fetch for supabase-js that answers from `db`. */
export const fakeFetch = (db: FakeDb): typeof fetch => async (input, init) => {
  const r = new Request(input as RequestInfo, init);
  return handle(db, { method: r.method, url: r.url, headers: r.headers, body: r.body ? await r.text() : null });
};
