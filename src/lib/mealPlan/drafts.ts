// The Tuesday drafts: every plan the coach has ticked (and that isn't in a
// draft or sent yet) goes into a Gmail draft for its gym — one for Sliema,
// one for Mriehel — with each plan attached as its own PDF. The coach opens
// Gmail and presses send. Runs every Tuesday morning (Supabase cron), or
// whenever the coach presses "Make the drafts now". Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import type { Answers } from '@/lib/assessment/questions';
import { createDraft, draftExists, gmailConnection, type Attachment } from '@/lib/gmail';
import { ibfLocation } from './questions';
import { PDF_BUCKET, storePdf } from './review';
import { planFileName } from './planDocument';

type Admin = ReturnType<typeof createAdminClient>;

/** Who each gym's draft goes to (the coach can still change it in Gmail before sending). */
export const DRAFT_RECIPIENTS: Record<string, { to: string[]; cc: string[] }> = {
  Sliema: { to: ['sliema@ironbodyfit.mt'], cc: ['julianfrazier21@gmail.com'] },
  Mriehel: { to: ['mriehel@ironbodyfit.mt'], cc: ['julianfrazier21@gmail.com'] },
  // Form answered without a location: no gym address, the coach fills it in.
  'No location': { to: [], cc: ['julianfrazier21@gmail.com'] },
};

/** Gmail's limit is 25 MB once encoded; attachments grow by a third, so stay well under. */
const MAX_ATTACHMENT_BYTES = 17 * 1024 * 1024;

/** Monday of the current week (Malta time), as YYYY-MM-DD. */
function weekOf(now = new Date()): string {
  const malta = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Malta' }));
  const day = (malta.getDay() + 6) % 7;
  malta.setDate(malta.getDate() - day);
  return `${malta.getFullYear()}-${String(malta.getMonth() + 1).padStart(2, '0')}-${String(malta.getDate()).padStart(2, '0')}`;
}

export const isTuesdayInMalta = (now = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'Europe/Malta' }).format(now) === 'Tuesday';

type Ticked = { id: string; requestId: string; name: string; location: string; pdfPath: string | null };

/** Ticked plans not yet in a draft, latest version per person, not already sent. */
async function tickedPlans(admin: Admin): Promise<Ticked[]> {
  const { data: plans } = await admin.from('meal_plans')
    .select('id, request_id, version, pdf_path')
    .not('approved_at', 'is', null).is('drafted_at', null)
    .order('version', { ascending: false });
  if (!plans?.length) return [];
  const { data: requests } = await admin.from('meal_plan_requests')
    .select('id, full_name, answers, status, source, is_test')
    .in('id', [...new Set(plans.map((p) => p.request_id))]);
  const seen = new Set<string>();
  const out: Ticked[] = [];
  for (const p of plans) {
    if (seen.has(p.request_id)) continue;
    seen.add(p.request_id);
    const r = requests?.find((x) => x.id === p.request_id);
    if (!r || r.source !== 'ironbodyfit' || r.status === 'sent' || r.is_test) continue;
    out.push({ id: p.id, requestId: r.id, name: r.full_name, location: ibfLocation(r.answers as Answers) ?? 'No location', pdfPath: p.pdf_path });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export type DraftResult = { location: string; plans: number; draftId?: string; error?: string };

/** Makes this week's drafts. Returns what was made, per gym. */
export async function makeDrafts(admin: Admin, appUrl: string): Promise<DraftResult[]> {
  if (!(await gmailConnection(admin))) throw new Error('Gmail is not connected — connect it on the Meal plans page.');
  const plans = await tickedPlans(admin);
  const results: DraftResult[] = [];
  const week = weekOf();

  for (const location of [...new Set(plans.map((p) => p.location))]) {
    const group = plans.filter((p) => p.location === location);
    // Each plan's PDF: the one made at the tick, or a fresh one if the plan changed since.
    const files: (Ticked & { attachment: Attachment })[] = [];
    for (const p of group) {
      try {
        const path = p.pdfPath ?? (await storePdf(admin, p.id, appUrl));
        const { data, error } = await admin.storage.from(PDF_BUCKET).download(path);
        if (error || !data) throw error ?? new Error('missing PDF');
        files.push({ ...p, attachment: { filename: planFileName(p.name), data: new Uint8Array(await data.arrayBuffer()) } });
      } catch (err) {
        results.push({ location, plans: 0, error: `${p.name}: couldn't make the PDF (${err instanceof Error ? err.message : err})` });
      }
    }
    // Split into several emails when the attachments get too big for one.
    const batches: typeof files[] = [];
    let size = Infinity;
    for (const f of files) {
      if (size + f.attachment.data.byteLength > MAX_ATTACHMENT_BYTES) { batches.push([]); size = 0; }
      batches[batches.length - 1].push(f);
      size += f.attachment.data.byteLength;
    }
    for (const [i, batch] of batches.entries()) {
      const part = batches.length > 1 ? ` (${i + 1} of ${batches.length})` : '';
      const subject = location === 'No location' ? `Meal Plans${part}` : `Meal Plans - ${location}${part}`;
      const text = [
        'Hi,',
        '',
        `Please find attached ${batch.length === 1 ? 'the meal plan' : `the ${batch.length} meal plans`} for Iron BodyFit${location === 'No location' ? '' : ` ${location}`}:`,
        ...batch.map((f) => `- ${f.name}`),
        '',
        'Thanks,',
        'Francesco',
      ].join('\n');
      const recipients = DRAFT_RECIPIENTS[location] ?? DRAFT_RECIPIENTS['No location'];
      const { data: row } = await admin.from('meal_plan_drafts')
        .insert({ location, week_of: week, plan_ids: batch.map((f) => f.id), status: 'drafted' }).select('id').single();
      try {
        const draftId = await createDraft(admin, { ...recipients, subject, text, attachments: batch.map((f) => f.attachment) });
        await admin.from('meal_plan_drafts').update({ gmail_draft_id: draftId, updated_at: new Date().toISOString() }).eq('id', row!.id);
        await admin.from('meal_plans').update({ drafted_at: new Date().toISOString(), draft_id: row!.id }).in('id', batch.map((f) => f.id));
        results.push({ location: `${location}${part}`, plans: batch.length, draftId });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await admin.from('meal_plan_drafts').update({ status: 'failed', error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', row!.id);
        results.push({ location: `${location}${part}`, plans: 0, error: message });
      }
    }
  }
  return results;
}

/**
 * Notices drafts that have left Gmail's Drafts folder (sent, or deleted).
 * "Plan sent" itself is still set from the coach's Sent mail (the PDF names),
 * so a deleted draft never marks anyone as sent.
 */
export async function checkDrafts(admin: Admin): Promise<number> {
  const { data: open } = await admin.from('meal_plan_drafts').select('id, gmail_draft_id').eq('status', 'drafted').not('gmail_draft_id', 'is', null).limit(20);
  let gone = 0;
  for (const d of open ?? []) {
    try {
      if (!(await draftExists(admin, d.gmail_draft_id!))) {
        await admin.from('meal_plan_drafts').update({ status: 'sent', updated_at: new Date().toISOString() }).eq('id', d.id);
        gone++;
      }
    } catch {
      // Gmail not reachable or disconnected — try again next time.
    }
  }
  return gone;
}
