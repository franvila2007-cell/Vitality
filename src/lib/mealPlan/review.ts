// What the coach can do to a finished plan on the review screen: tick it,
// swap a photo (from the saved alternatives or an upload), swap a recipe for
// a new one with the same calories, or fix a recipe's name or method. Every
// change re-checks the plan, and photo choices are remembered in
// meal_photo_library so the app gets them right by itself next time.
// Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import type { Answers } from '@/lib/assessment/questions';
import { checkPlan, hydrate, startPlan, type PlanState } from './pipeline';
import { findPhoto, rememberPhoto, storeChosenOption, PHOTO_BUCKET, type PhotoOption } from './photos';
import { repairRecipes } from './recipes';
import { ibfLocation } from './questions';
import { planFileName, renderPlanHtml } from './planDocument';
import { htmlToPdf, shrinkPhotos } from './planPdf';
import type { Issue } from './validate';
import { turnLinkOn } from '@/lib/clientPlan/server';
import { hasClientPage } from './brands';

type Admin = ReturnType<typeof createAdminClient>;

export const PDF_BUCKET = 'meal-plan-pdfs';

export class ReviewError extends Error {}

export async function loadPlan(admin: Admin, planId: string) {
  const { data: plan } = await admin.from('meal_plans')
    .select('id, request_id, version, status, state, issues, approved_at, pdf_path, drafted_at, gamma_url, created_at')
    .eq('id', planId).maybeSingle();
  if (!plan) throw new ReviewError('Plan not found');
  const { data: request } = await admin.from('meal_plan_requests').select('id, full_name, email, answers, status, source, created_at').eq('id', plan.request_id).single();
  return { plan, request: request!, state: plan.state as PlanState };
}

export const blockers = (issues: Issue[]) => issues.filter((i) => i.level === 'blocker');

/** Saves a changed plan: re-checks it, and drops the old PDF so a fresh one is made. */
export async function savePlanState(admin: Admin, planId: string, state: PlanState, answers: Answers): Promise<Issue[]> {
  const { issues, libraryHtml } = checkPlan(state, ibfLocation(answers));
  const { error } = await admin.from('meal_plans').update({
    state: state as never,
    issues: issues as never,
    library_html: libraryHtml,
    status: blockers(issues).length ? 'needs_review' : 'ready',
    pdf_path: null,
    updated_at: new Date().toISOString(),
  }).eq('id', planId);
  if (error) throw error;
  return issues;
}

function recipeOf(state: PlanState, name: string) {
  const r = state.recipes?.find((x) => x.name === name);
  if (!r) throw new ReviewError(`No recipe called "${name}" in this plan`);
  return r;
}

/** Puts the coach's chosen photo on a recipe; the old one is remembered as wrong for this dish. */
export async function choosePhoto(admin: Admin, planId: string, recipeName: string, option: PhotoOption): Promise<Issue[]> {
  const { request, state } = await loadPlan(admin, planId);
  const r = recipeOf(state, recipeName);
  const old = state.photos?.[r.name];
  const chosen = await storeChosenOption(admin, planId, r, option);
  await Promise.all([
    old && old.url !== chosen.url ? rememberPhoto(admin, r, old, 'rejected') : null,
    rememberPhoto(admin, r, chosen, 'approved'),
  ]);
  state.photos = { ...state.photos, [r.name]: chosen };
  // The old photo stays available as an option in case the coach changes their mind.
  const opts = (state.photoOptions?.[r.name] ?? []).filter((o) => !(o.source === option.source && o.id === option.id));
  state.photoOptions = { ...state.photoOptions, [r.name]: opts };
  return savePlanState(admin, planId, state, request.answers as Answers);
}

/** Stores a photo the coach uploaded (shrunk to a web-sized JPEG) and uses it for the recipe. */
export async function uploadPhoto(admin: Admin, planId: string, recipeName: string, file: File): Promise<Issue[]> {
  if (!file.type.startsWith('image/') && file.type !== '') throw new ReviewError('That file is not an image');
  if (file.size > 20 * 1024 * 1024) throw new ReviewError('Photos must be under 20 MB');
  const { default: sharp } = await import('sharp');
  let body: Buffer;
  try {
    // The browser already shrinks it; this keeps every stored photo small and upright either way.
    body = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch {
    throw new ReviewError("Couldn't read that photo — try a JPEG or PNG");
  }
  const id = crypto.randomUUID();
  const path = `${planId}/upload-${id}.jpg`;
  const { error } = await admin.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;
  const url = admin.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
  return choosePhoto(admin, planId, recipeName, { source: 'upload', id, preview: url, full: url, pageUrl: url, photographer: null });
}

/** Replaces one recipe with a new one for the same meal (same calories), and finds its photo. */
export async function swapRecipe(admin: Admin, planId: string, recipeName: string): Promise<Issue[]> {
  const { request, state } = await loadPlan(admin, planId);
  const r = recipeOf(state, recipeName);
  const intake = hydrate(state.intake!);
  const others = state.recipes!.filter((x) => x !== r);
  const { recipes } = await repairRecipes(intake, state.targets!.meals, others);
  const added = recipes.filter((x) => !others.includes(x));
  if (!added.length) throw new ReviewError("Couldn't write a replacement recipe — try again");
  // Keep the new recipe in the old one's place.
  const next = [...state.recipes!];
  next[next.indexOf(r)] = added[0];
  const newRecipe = added[0];
  const usage = [...(state.usage ?? [])];
  const found = await findPhoto(admin, planId, newRecipe, intake.rules, usage, !!intake.personal).catch(() => ({ photo: null, options: [] }));
  const photos = { ...state.photos };
  const photoOptions = { ...state.photoOptions };
  delete photos[r.name];
  delete photoOptions[r.name];
  photos[newRecipe.name] = found.photo;
  photoOptions[newRecipe.name] = found.options;
  return savePlanState(admin, planId, { ...state, recipes: next, photos, photoOptions, usage }, request.answers as Answers);
}

/** Looks again for every recipe that has no photo (closest match allowed). */
export async function refindPhotos(admin: Admin, planId: string): Promise<Issue[]> {
  const { request, state } = await loadPlan(admin, planId);
  const intake = hydrate(state.intake!);
  const todo = (state.recipes ?? []).filter((r) => !state.photos?.[r.name]);
  const usage = [...(state.usage ?? [])];
  const photos = { ...state.photos };
  const photoOptions = { ...state.photoOptions };
  for (let i = 0; i < todo.length; i += 3) {
    const batch = todo.slice(i, i + 3);
    const found = await Promise.all(batch.map((r) => findPhoto(admin, planId, r, intake.rules, usage, !!intake.personal).catch(() => null)));
    batch.forEach((r, n) => {
      const f = found[n];
      if (!f) return;
      photos[r.name] = f.photo;
      // Keep the options already gathered and add any new ones.
      const old = photoOptions[r.name] ?? [];
      photoOptions[r.name] = [...old, ...f.options.filter((o) => !old.some((x) => x.source === o.source && x.id === o.id))].slice(0, 16);
    });
  }
  return savePlanState(admin, planId, { ...state, photos, photoOptions, usage }, request.answers as Answers);
}

/** Fixes a recipe's name or method wording (amounts and macros stay as calculated). */
export async function editRecipeText(admin: Admin, planId: string, recipeName: string, edit: { name?: string; method?: string }): Promise<Issue[]> {
  const { request, state } = await loadPlan(admin, planId);
  const r = recipeOf(state, recipeName);
  const name = edit.name?.trim() || r.name;
  const method = edit.method?.trim() || r.method;
  if (name !== r.name && state.recipes!.some((x) => x.name === name)) throw new ReviewError('Another recipe already has that name');
  // The steps are the method cut up, so a rewritten method drops them (the page then splits it by sentence).
  const updated = { ...r, name, method, ...(method !== r.method ? { steps: undefined } : {}) };
  const recipes = state.recipes!.map((x) => (x === r ? updated : x));
  const photos = { ...state.photos };
  const photoOptions = { ...state.photoOptions };
  if (name !== r.name) {
    photos[name] = photos[r.name] ?? null; delete photos[r.name];
    photoOptions[name] = photoOptions[r.name] ?? []; delete photoOptions[r.name];
  }
  return savePlanState(admin, planId, { ...state, recipes, photos, photoOptions }, request.answers as Answers);
}

/** The plan's PDF, made fresh from the current plan. */
export async function renderPdf(admin: Admin, planId: string, appUrl: string): Promise<{ pdf: Uint8Array; fileName: string }> {
  const { state } = await loadPlan(admin, planId);
  const intake = state.intake!;
  const photos = await shrinkPhotos(new Map<string, string | null>(state.recipes!.map((r) => [r.name, state.photos?.[r.name]?.url ?? null])));
  const html = renderPlanHtml({ fullName: intake.fullName, firstName: intake.firstName, targets: state.targets!, rules: intake.rules, recipes: state.recipes!, photos }, appUrl);
  return { pdf: await htmlToPdf(html), fileName: planFileName(intake.fullName) };
}

/** Makes the PDF and keeps it in storage (for the Tuesday drafts). Returns its path. */
export async function storePdf(admin: Admin, planId: string, appUrl: string): Promise<string> {
  const { pdf, fileName } = await renderPdf(admin, planId, appUrl);
  const path = `${planId}/${fileName}`;
  const { error } = await admin.storage.from(PDF_BUCKET).upload(path, pdf, { contentType: 'application/pdf', upsert: true });
  if (error) throw error;
  await admin.from('meal_plans').update({ pdf_path: path }).eq('id', planId);
  return path;
}

/**
 * The coach's tick. Refused while the plan has a blocker (e.g. a recipe with
 * no photo). Every photo in a ticked plan is remembered as right for its dish.
 * A gym plan's PDF is made straight away so the Tuesday draft only has to
 * attach it; a Vitality client gets their private page instead.
 */
export async function approvePlan(admin: Admin, planId: string, coachId: string, appUrl: string): Promise<void> {
  const { plan, request, state } = await loadPlan(admin, planId);
  const ownPage = hasClientPage(request?.source);
  const open = blockers((plan.issues as Issue[]) ?? []);
  if (open.length) throw new ReviewError(`Fix these first: ${open.map((i) => i.message).join(' ')}`);
  if (plan.drafted_at) throw new ReviewError('This plan is already in a Gmail draft');
  for (const r of state.recipes ?? []) {
    const p = state.photos?.[r.name];
    if (p) await rememberPhoto(admin, r, p, 'approved');
  }
  if (!ownPage) await storePdf(admin, planId, appUrl);
  const { error } = await admin.from('meal_plans').update({ approved_at: new Date().toISOString(), approved_by: coachId }).eq('id', planId);
  if (error) throw error;
  // The client's private page. The tick stands even if this fails: the review screen then offers to make the link.
  if (ownPage) await turnLinkOn(admin, plan.request_id).catch((err) => console.error('client plan link failed', { planId, message: err?.message }));
}

/** Takes the tick off again (only before the plan has gone into a draft). */
export async function unapprovePlan(admin: Admin, planId: string): Promise<void> {
  const { plan } = await loadPlan(admin, planId);
  if (plan.drafted_at) throw new ReviewError('This plan is already in a Gmail draft');
  await admin.from('meal_plans').update({ approved_at: null, approved_by: null }).eq('id', planId);
}

/**
 * Throws this plan away and builds a brand-new one (a new version) from the
 * same form, in the background. The old plan loses its tick so it can't go
 * into a draft. Returns the new plan's id.
 */
export async function redoPlan(admin: Admin, planId: string): Promise<string> {
  const { plan } = await loadPlan(admin, planId);
  if (plan.drafted_at) throw new ReviewError('This plan is already in a Gmail draft');
  const { data: newer } = await admin.from('meal_plans').select('id').eq('request_id', plan.request_id).gt('version', plan.version).limit(1).maybeSingle();
  if (newer) throw new ReviewError('A newer version of this plan already exists — open it from the Meal plans page');
  await admin.from('meal_plans').update({ approved_at: null, approved_by: null }).eq('id', planId);
  return startPlan(admin, plan.request_id);
}
