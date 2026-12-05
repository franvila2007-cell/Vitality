// The coach's Gmail, used only to create drafts (the coach always presses
// send). Connected once from the meal-plans page with Google sign-in: the
// gmail.compose permission lets the app make drafts, nothing else. The
// refresh token lives in gmail_connection, which only the server can read.
// Needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET. Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';

type Admin = ReturnType<typeof createAdminClient>;

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.compose'];

export const gmailConfigured = () => !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
export const gmailRedirectUri = (appUrl: string) => `${appUrl}/api/google/gmail/callback`;

export function gmailAuthUrl(appUrl: string, state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!,
    redirect_uri: gmailRedirectUri(appUrl),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!, ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || json.error) throw new Error(`Google sign-in failed: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

/** Finishes the Google sign-in and saves the connection. Returns the Gmail address. */
export async function connectGmail(admin: Admin, appUrl: string, code: string): Promise<string> {
  const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: gmailRedirectUri(appUrl) });
  if (!t.refresh_token) throw new Error('Google did not give a lasting permission — remove the app at myaccount.google.com/permissions and connect again.');
  const payload = JSON.parse(Buffer.from((t.id_token ?? '').split('.')[1] ?? '', 'base64url').toString() || '{}') as { email?: string };
  const email = payload.email ?? 'unknown';
  const { error } = await admin.from('gmail_connection').upsert({ id: 1, email, refresh_token: t.refresh_token, connected_at: new Date().toISOString() });
  if (error) throw error;
  return email;
}

export async function gmailConnection(admin: Admin): Promise<{ email: string; connected_at: string } | null> {
  const { data } = await admin.from('gmail_connection').select('email, connected_at').eq('id', 1).maybeSingle();
  return data;
}

async function accessToken(admin: Admin): Promise<string> {
  const { data } = await admin.from('gmail_connection').select('refresh_token').eq('id', 1).maybeSingle();
  if (!data) throw new Error('Gmail is not connected — connect it on the Meal plans page.');
  try {
    return (await tokenRequest({ refresh_token: data.refresh_token, grant_type: 'refresh_token' })).access_token!;
  } catch (err) {
    throw new Error(`Gmail connection expired — reconnect it on the Meal plans page. (${err instanceof Error ? err.message : err})`);
  }
}

export type Attachment = { filename: string; data: Uint8Array };

const wrap = (b64: string) => b64.replace(/.{1,76}/g, '$&\r\n');
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);

/** A plain-text email with PDF attachments, as raw MIME. */
function buildMime(m: { to: string[]; cc: string[]; subject: string; text: string; attachments: Attachment[] }): string {
  const boundary = `vitality-${crypto.randomUUID()}`;
  const head = [
    m.to.length ? `To: ${m.to.join(', ')}` : '',
    m.cc.length ? `Cc: ${m.cc.join(', ')}` : '',
    `Subject: ${encodeHeader(m.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ].filter(Boolean).join('\r\n');
  const parts = [
    `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(Buffer.from(m.text).toString('base64'))}`,
    ...m.attachments.map((a) => `--${boundary}\r\nContent-Type: application/pdf; name="${a.filename}"\r\nContent-Disposition: attachment; filename="${a.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(Buffer.from(a.data).toString('base64'))}`),
  ];
  return `${head}\r\n\r\n${parts.join('\r\n')}\r\n--${boundary}--\r\n`;
}

/** Creates a draft in the coach's Gmail. Returns the draft id. */
export async function createDraft(admin: Admin, m: { to: string[]; cc: string[]; subject: string; text: string; attachments: Attachment[] }): Promise<string> {
  const token = await accessToken(admin);
  // The upload endpoint takes the whole email (up to 35 MB) as-is.
  const res = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/drafts?uploadType=media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'message/rfc822' },
    body: buildMime(m),
    signal: AbortSignal.timeout(60_000),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!res.ok || !json.id) throw new Error(`Gmail refused the draft: ${json.error?.message ?? res.status}`);
  return json.id;
}

/** True while the draft is still in Gmail's Drafts (it disappears once sent or deleted). */
export async function draftExists(admin: Admin, draftId: string): Promise<boolean> {
  const token = await accessToken(admin);
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/drafts/${encodeURIComponent(draftId)}?format=minimal`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Gmail check failed (${res.status})`);
  return true;
}
