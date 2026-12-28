import { createHmac, timingSafeEqual } from 'node:crypto';
import type { createAdminClient } from '@/lib/supabase/admin';
import type { P2027MemberRow } from '@/lib/supabase/database.types';
import { answerPicks, type Answers } from '@/lib/assessment/questions';
import { clientSetupFromAssessment } from '@/lib/assessment/clientSetup';
import { DEFAULT_HABITS } from '@/lib/coach/defaultHabits';
import { markContactWon } from '@/lib/crm/ingest';
import { sendEmail } from '@/lib/email';
import { emailButton, escapeHtml as esc } from '@/lib/reminderEmail';
import { APP_URL } from '@/lib/shareLinks';
import { P2027_START, P2027_WEEKS } from './config';

type Admin = ReturnType<typeof createAdminClient>;

// Project 2027 members also get the Vitality app. The moment someone finishes
// onboarding we create their (pending) client account and email them one link.
//
// The link in the email is our own permanent address (/project-2027/app/<token>),
// not Supabase's one-time invite link: when it's opened we make a fresh invite
// link right then and send them on to it. So it never expires, and an email
// scanner that "pre-opens" links can't use it up. Until they've chosen a password
// every tap brings them back to that step (opening the link once confirms the
// email and sets a hidden random password, so only the set-password page's own
// password_chosen marker means "finished"). Once they've set one
// the same link simply takes them to the login page.

// ── signed link token ───────────────────────────────────────────────────────
function sign(memberId: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return createHmac('sha256', key).update(`p2027-app:${memberId}`).digest('base64url').slice(0, 32);
}
export const appLinkToken = (memberId: string) => `${memberId}.${sign(memberId)}`;
export function memberIdFromToken(token: string): string | null {
  const [id, sig] = token.split('.');
  if (!id || !sig || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const want = Buffer.from(sign(id));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}
export const appLinkUrl = (memberId: string) => `${APP_URL}/reinvention/app/${appLinkToken(memberId)}`;

// ── the account ─────────────────────────────────────────────────────────────
// Starting targets use the same estimate as the assessment's "add client" flow;
// the coach edits them on the client page any time.
function startingSetup(m: P2027MemberRow) {
  const dob = new Date(); dob.setFullYear(dob.getFullYear() - m.age);
  const train = m.training_days !== '0';
  const a: Answers = {
    full_name: `${m.first_name} ${m.last_name}`, email: m.email,
    weight: String(m.weight_kg), height: String(m.height_cm), dob: dob.toISOString().slice(0, 10),
    sex: m.gender === 'Male' ? 'Male' : 'Female',
    trains: train ? 'Yes' : 'No', training_days: m.training_days,
    // Fat loss wins when they picked both; muscle gain only counts on its own.
    goals: answerPicks(m.main_goal).includes('Muscle gain') && !answerPicks(m.main_goal).includes('Fat loss') ? ['Muscle gain'] : ['Fat loss'],
  };
  return clientSetupFromAssessment(a);
}

async function hasPassword(admin: Admin, userId: string): Promise<boolean> {
  const { data, error } = await admin.rpc('account_has_password', { p_user: userId });
  if (error) throw new Error(`password check failed (${error.code})`);
  return data === true;
}

async function pendingFreshInvite(admin: Admin, m: P2027MemberRow) {
  return admin.auth.admin.generateLink({
    type: 'invite', email: m.email,
    options: { data: { role: 'client', full_name: `${m.first_name} ${m.last_name}` }, redirectTo: `${APP_URL}/auth/callback` },
  });
}

/** Where the permanent link should send this member right now. */
export async function destinationFor(admin: Admin, memberId: string): Promise<string> {
  const { data: m } = await admin.from('p2027_members').select('*').eq('id', memberId).maybeSingle();
  if (!m) return `${APP_URL}/login`;
  if (m.client_id) {
    const { data: u } = await admin.auth.admin.getUserById(m.client_id);
    if (u.user?.email && !(await hasPassword(admin, m.client_id))) {
      // Supabase only makes invite links for unconfirmed emails; after that it's a recovery link.
      const { data } = u.user.email_confirmed_at
        ? await admin.auth.admin.generateLink({ type: 'recovery', email: u.user.email, options: { redirectTo: `${APP_URL}/auth/callback` } })
        : await pendingFreshInvite(admin, m);
      if (data?.properties?.action_link) return data.properties.action_link;
    }
  }
  return `${APP_URL}/login`;
}

export type SetupResult = { status: 'sent' | 'already_had_app' | 'not_sent'; note?: string };

/**
 * Creates the member's app account (if they don't have one) and emails them the link.
 * Safe to run again (the coach's "email it again" button): it never makes a second
 * account. Never throws; what happened is saved on the member for the coach page.
 */
export async function setUpApp(admin: Admin, memberId: string): Promise<SetupResult> {
  const finish = async (result: SetupResult, extra: { client_id?: string | null; sent?: boolean } = {}) => {
    await admin.from('p2027_members').update({
      ...(extra.client_id !== undefined ? { client_id: extra.client_id } : {}),
      ...(extra.sent ? { app_invite_sent_at: new Date().toISOString() } : {}),
      app_invite_note: result.status === 'not_sent' ? (result.note ?? 'Not sent') : null,
    }).eq('id', memberId);
    return result;
  };
  try {
    const { data: m, error: loadError } = await admin.from('p2027_members').select('*').eq('id', memberId).maybeSingle();
    if (loadError) throw new Error(`member load failed (${loadError.code})`);
    if (!m) return { status: 'not_sent', note: 'Member not found' };

    let clientId = m.client_id;
    let created = false;
    if (!clientId) {
      const { data: existing, error: lookupError } = await admin.from('profiles').select('id, role, archived_at').ilike('email', m.email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
      if (lookupError) throw new Error(`account lookup failed (${lookupError.code})`);
      if (existing?.role === 'coach') return finish({ status: 'not_sent', note: 'This email is your own coach login, so no client account was made. Use a different email.' });
      if (existing) {
        clientId = existing.id;
        if (existing.archived_at) return finish({ status: 'not_sent', note: 'They have an archived client account. Add them back from the Clients list.' }, { client_id: clientId });
      } else {
        const { data: made, error } = await pendingFreshInvite(admin, m);
        if (error || !made.user) return finish({ status: 'not_sent', note: 'Could not create their app account.' });
        clientId = made.user.id;
        created = true;
        const s = startingSetup(m);
        // Day 1 in the app is the programme's first Monday, or the day they join if it's already running.
        const today = new Date().toISOString().slice(0, 10);
        const startDate = today < P2027_START ? P2027_START : today;
        const seeded = await Promise.all([
          admin.from('client_profiles').insert({
            user_id: clientId, start_date: startDate, program_length_days: P2027_WEEKS * 7, start_weight: s.startWeight, current_weight: s.startWeight,
            goal_weight: s.goalWeight, goal_type: s.goalType, updated_by: 'coach',
          }),
          admin.from('targets').insert({ user_id: clientId, calories: s.calories, protein_g: s.proteinG, carbs_g: s.carbsG, fat_g: s.fatG, updated_by: 'coach' }),
          admin.from('habits').insert(DEFAULT_HABITS.map((h, i) => ({ user_id: clientId!, key: h.key, label: h.label, tag: h.tag, sort_order: i }))),
        ]);
        const failed = seeded.find((r) => r.error)?.error;
        if (failed) console.error('project 2027 starting targets failed', failed.code);
        await markContactWon(admin, { email: m.email, fullName: `${m.first_name} ${m.last_name}`, clientId, restored: false });
      }
    }

    const from = process.env.RESEND_REMINDER_FROM;
    if (!process.env.RESEND_API_KEY || !from) return finish({ status: 'not_sent', note: 'Emails are not set up on this server.' }, { client_id: clientId });

    const pending = !(await hasPassword(admin, clientId));
    const mail = buildAppEmail({ firstName: m.first_name, pending, link: pending ? appLinkUrl(m.id) : `${APP_URL}/login` });
    await sendEmail({
      from, to: m.email, replyTo: process.env.NOTIFY_EMAIL, subject: mail.subject, html: mail.html, text: mail.text,
      // the automatic send is once-only; the coach's resend gets a new key each hour
      idempotencyKey: created ? `p2027-app-${m.id}` : `p2027-app-${m.id}-${new Date().toISOString().slice(0, 13)}`,
    });
    return finish({ status: pending ? 'sent' : 'already_had_app' }, { client_id: clientId, sent: true });
  } catch (err) {
    console.error('project 2027 app setup failed', err instanceof Error ? err.message.slice(0, 200) : 'unknown');
    return finish({ status: 'not_sent', note: 'The email could not be sent. Try "Email the app link again".' });
  }
}

// ── the email ───────────────────────────────────────────────────────────────
export function buildAppEmail(i: { firstName: string; pending: boolean; link: string }): { subject: string; html: string; text: string } {
  const first = i.firstName.trim() || 'there';
  const checkin = `${APP_URL}/reinvention/check-in`;
  const subject = `Welcome to the Vitality Reinvention Programme, ${first}: get your Vitality app`;
  const intro = i.pending
    ? 'Your Vitality app is where you log your food, track your weight and see your plan. Setting it up takes a minute.'
    : 'You already have the Vitality app, so there is nothing new to set up. Just log in with your usual details.';
  const stepOne = i.pending ? 'Tap the button and choose a password.' : 'Tap the button to log in.';
  const button = i.pending ? 'Set up my app' : 'Open my app';
  const phone = [
    'iPhone: open the link in Safari, tap the Share button, then "Add to Home Screen".',
    'Android: open the link in Chrome, tap the ⋮ menu, then "Install app" (or "Add to Home screen").',
  ];
  const text = [
    `Hi ${first},`, '', `You're in. Welcome to the Vitality Reinvention Programme.`, '', intro, '',
    `1. ${stepOne}`, i.link, '',
    '2. Put it on your phone like a normal app:', ...phone.map((p) => `   - ${p}`), '',
    `Every Sunday, send your weekly check-in (under 2 minutes): ${checkin}`, '',
    'Your meal plan is on its way within 7 days.', '', 'Francesco',
  ].join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#222222;">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;">
<p style="margin:0 0 4px;font-size:13px;color:#12a39a;font-weight:600;letter-spacing:.04em;text-transform:uppercase;">Vitality Reinvention Programme</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;">You&rsquo;re in, ${esc(first)}.</h1>
<p style="margin:0 0 16px;font-size:15px;">${esc(intro)}</p>
<p style="margin:0 0 8px;font-size:15px;font-weight:600;">1. ${esc(stepOne)}</p>
<p style="margin:0 0 20px;">${emailButton(i.link, button, true)}</p>
<p style="margin:0 0 8px;font-size:15px;font-weight:600;">2. Put it on your phone like a normal app</p>
<div style="border-radius:12px;background:#e8f7f3;padding:14px 16px;margin:0 0 20px;font-size:14px;line-height:1.5;">
<p style="margin:0 0 8px;"><b>iPhone:</b> open the link in Safari, tap the Share button, then &ldquo;Add to Home Screen&rdquo;.</p>
<p style="margin:0;"><b>Android:</b> open the link in Chrome, tap the &#8942; menu, then &ldquo;Install app&rdquo; (or &ldquo;Add to Home screen&rdquo;).</p>
</div>
<p style="margin:0 0 16px;font-size:15px;"><b>Every Sunday</b> send your weekly check-in. It takes under 2 minutes.</p>
<p style="margin:0 0 20px;">${emailButton(checkin, 'Weekly check-in', false)}</p>
<p style="margin:0;font-size:15px;">Your meal plan is on its way within 7 days.</p>
<p style="margin:16px 0 0;font-size:15px;">Francesco</p>
</div>
<p style="max-width:480px;margin:12px auto 0;font-size:12px;color:#888888;text-align:center;">You&rsquo;re getting this because you joined the Vitality Reinvention Programme.</p>
</body></html>`;
  return { subject, html, text };
}
