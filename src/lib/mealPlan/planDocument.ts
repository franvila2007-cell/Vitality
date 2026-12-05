// The client's meal plan as a print-ready HTML page, laid out like the
// "Vitality x Iron BodyFit Meal Plan" Gamma template (A4, nine pages for a
// two-meal plan, ten with breakfast). planPdf.ts turns it into the PDF that
// goes to the client. All the client-specific wording comes from planTexts()
// in gammaContent.ts, so it reads exactly like the Gamma plans did.
import { BRAND, planTexts, recipeIngredientsLine } from './gammaContent';
import type { FoodRules } from './intake';
import type { Recipe } from './recipes';
import type { Targets } from './targets';

export type PlanDocumentInput = {
  fullName: string;
  firstName: string;
  targets: Targets;
  rules: FoodRules;
  recipes: Recipe[];
  /** Photo URL per recipe name; null = no photo yet (shows a placeholder, and the plan can't be approved) */
  photos: Map<string, string | null>;
};

export const planTitle = (fullName: string) => `${fullName} – Vitality x ${BRAND} Meal Plan`;
/** File name for the PDF, e.g. "Julian-Galea-Vitality-x-Iron-BodyFit-Meal-Plan.pdf" (the name the Sent check looks for). */
export const planFileName = (fullName: string) =>
  `${`${fullName} Vitality x ${BRAND} Meal Plan`.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.pdf`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
  @page { size: A4; margin: 0; }
  :root {
    --navy: #2D3A6E; --teal: #26A688; --red: #C0392B;
    --mint: #D6F4EE; --mint-2: #DDF8F2; --mint-line: #B9E3DA; --mint-strong: #B4EEE0;
    --alert: #F44444; --ink: #192248;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { font-family: 'Inter', sans-serif; color: var(--navy); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; height: 297mm; position: relative; overflow: hidden; padding: 56px 52px 90px; page-break-after: always; background: #fff; }
  .page:last-child { page-break-after: auto; }
  .logo { position: absolute; left: 44px; bottom: 30px; height: 44px; }
  h1 { font-size: 34px; font-weight: 700; line-height: 1.12; letter-spacing: -0.5px; margin-bottom: 22px; }
  h4 { font-size: 18.5px; font-weight: 700; line-height: 1.3; }
  p { font-size: 15.5px; line-height: 1.62; }
  b { font-weight: 700; }
  ul, ol { padding-left: 26px; }
  li { font-size: 15.5px; line-height: 1.62; margin: 4px 0; padding-left: 4px; }
  a { color: var(--teal); font-weight: 600; }
  .cover { padding-top: 44px; }
  .cover .bg { position: absolute; inset: -6px; background-position: center; background-size: cover; background-repeat: no-repeat; }
  .cover .veil { position: absolute; inset: 0; background: rgba(255,255,255,.74); }
  .cover .body { position: relative; }
  .cover h1 { font-size: 46px; line-height: 1.2; margin-bottom: 22px; }
  .lead { font-size: 20px; line-height: 1.66; margin-bottom: 18px; }
  .box { background: var(--mint); border: 1px solid var(--mint-line); border-radius: 5px; padding: 16px 15px; margin-top: 14px; }
  .box h4 { margin-bottom: 10px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 18px 0 20px; }
  .tint { background: var(--mint-2); border-radius: 10px; padding: 18px 14px 14px; margin-left: -14px; }
  .cols h4 { margin-bottom: 12px; }
  .plain { padding-top: 18px; }
  .label { display: inline-flex; align-items: center; gap: 8px; background: var(--mint); border-radius: 4px; padding: 7px 12px; font-size: 11.5px; letter-spacing: .4px; text-transform: uppercase; margin-top: 14px; }
  .stats { display: grid; grid-template-columns: 1fr 1fr; row-gap: 34px; text-align: center; margin: 20px 0 26px; }
  .stat .num { font-size: 60px; font-weight: 800; letter-spacing: -1.5px; line-height: 1.1; }
  .stat h4 { margin: 10px 0 8px; }
  .stat p { padding: 0 6px; }
  .arrows { display: grid; gap: 4px; margin-top: 24px; }
  .arrow { height: 68px; background: var(--mint); border: 1px solid var(--mint-line); clip-path: polygon(0 0, 95% 0, 100% 50%, 95% 100%, 0 100%, 5% 50%); }
  .arrow-text { padding: 18px 14px 0; }
  .arrow-text h4 { margin-bottom: 10px; }
  .aside { display: flex; gap: 14px; background: var(--mint); border-radius: 5px; padding: 12px 18px; margin: 14px 0 12px; }
  .aside p { color: #111; font-size: 13.2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10px; row-gap: 22px; margin-top: 12px; }
  .card img, .card .nophoto { width: 196px; height: 121px; object-fit: cover; border-radius: 4px; display: block; margin-bottom: 10px; }
  .card .nophoto { background: #f1efe8; border: 2px dashed #e24b4a; color: #a32d2d; font: 700 12px 'Inter', sans-serif; display: grid; place-items: center; }
  .card h4 { font-size: 15.5px; margin-bottom: 4px; padding-right: 30px; }
  .card p { font-size: 12.6px; line-height: 1.5; color: #3a4675; }
  .card .macro { font-size: 10px; font-weight: 700; color: var(--navy); margin-top: 4px; }
  .recipes p.intro { font-size: 13.2px; line-height: 1.6; }
  .sidebox { border: 1.5px solid var(--mint-line); border-left: 6px solid var(--teal); border-radius: 5px; padding: 16px 18px; margin-top: 14px; }
  .sidebox h4 { margin-bottom: 10px; }
  .callout { border-radius: 6px; padding: 20px 14px; margin-top: 16px; }
  .callout p { font-weight: 700; }
  .callout.mint { background: var(--mint-strong); } .callout.mint p { color: #000; }
  .callout.red { background: var(--alert); } .callout.red p { color: #fff; font-weight: 400; }
  .callout.ink { background: var(--ink); } .callout.ink p { color: #fff; }
  .joined { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--mint); border: 1px solid var(--mint-line); border-radius: 6px; margin: 18px 0 14px; }
  .joined > div { padding: 16px 14px; border-left: 2px solid #c7e7df; }
  .joined > div:first-child { border-left: 0; }
  .joined h4 { margin-bottom: 10px; }
  .timeline { position: relative; margin: 26px 0 22px; }
  .timeline .spine { position: absolute; left: 50%; top: 10px; bottom: -14px; width: 1.5px; background: var(--mint-line); }
  .tl-grid { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(84px, auto); }
  .step { position: relative; min-height: 28px; }
  .step .n { position: absolute; top: 0; width: 28px; height: 28px; background: var(--mint); border: 1px solid var(--mint-line); border-radius: 4px; display: grid; place-items: center; font-weight: 700; font-size: 18px; z-index: 1; }
  .step .tick { position: absolute; top: 14px; width: 36px; height: 1.5px; background: var(--mint-line); }
  .step.l { grid-column: 1; text-align: right; padding-right: 64px; padding-left: 14px; } .step.l .n { right: -14px; } .step.l .tick { right: 14px; }
  .step.r { grid-column: 2; padding-left: 64px; padding-right: 10px; } .step.r .n { left: -14px; } .step.r .tick { left: 14px; }
  .step h4 { margin-bottom: 8px; line-height: 28px; }
  .outline3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 10px; }
  .outline3 > div { border: 1.5px solid var(--mint-line); border-radius: 5px; padding: 14px 13px; }
  .outline3 h4 { margin-bottom: 8px; }
  .closing { display: flex; flex-direction: column; justify-content: center; }
  .quote { border-left: 2px solid var(--teal); padding: 50px 20px; margin-top: 16px; }
  .btns { display: flex; gap: 8px; margin-top: 16px; }
  .btn { display: inline-block; color: #fff; text-decoration: none; font-weight: 700; font-size: 15px; padding: 12px 14px; border-radius: 5px; }
  .teal { color: var(--teal); } .red { color: var(--red); }
`;

function recipeCard(r: Recipe, photo: string | null, prefix = ''): string {
  const d = r.fit.nutrition.display;
  const img = photo
    ? `<img src="${esc(photo)}" alt="${esc(r.name)}">`
    : '<div class="nophoto">Photo needed</div>';
  return `<div class="card">${img}<h4>${esc(prefix + r.name)}</h4><p>${esc(`${recipeIngredientsLine(r)}. ${r.method}`)}</p><p class="macro">${d.kcal} kcal · P: ${d.protein}g · C: ${d.carbs}g · F: ${d.fat}g</p></div>`;
}

/**
 * The whole plan as one HTML document. `assetBase` is where the app serves
 * /meal-plan/cover-bg.jpg and /meal-plan/logo.png (the app's own URL).
 */
export function renderPlanHtml(p: PlanDocumentInput, assetBase: string): string {
  const t = p.targets;
  const x = planTexts(p);
  const logo = `<img class="logo" src="${esc(assetBase)}/meal-plan/logo.png" alt="Vitality × ${BRAND}">`;
  const page = (inner: string, cls = '') => `<section class="page ${cls}">${inner}${logo}</section>`;
  const cards = (slot: string, prefix = '') => x.bySlot(slot).map((r) => recipeCard(r, p.photos.get(r.name) ?? null, prefix)).join('');
  const brand = `<span class="red">${BRAND}</span>`;

  const pages: string[] = [];

  pages.push(page(`<div class="bg" style="background-image:url('${esc(assetBase)}/meal-plan/cover-bg.jpg')"></div><div class="veil"></div>
  <div class="body">
    <h1><span class="teal">VITALITY</span> × ${brand}<br>Personal Meal Plan</h1>
    <p class="lead">${esc(x.welcome)}</p>
    <p>This plan prioritises fresh whole foods to support your health, fitness, and long-term wellbeing, while fitting naturally into your daily routine, laying the foundation for lasting results.</p>
    <div class="box"><h4>Your Goal</h4><p>${esc(t.goalLabel)}</p></div>
    <div class="box"><h4>Your Approach</h4><p>${esc(x.approach)}</p></div>
  </div>`, 'cover'));

  pages.push(page(`<h1>The Philosophy</h1>
  <p><b>We believe that food quality matters more than quantity. Our approach is grounded in evidence and designed to be sustainable for life</b></p>
  <div class="cols">
    <div class="tint"><h4>What We Prioritise</h4><ul><li>Fresh meat, fresh poultry, eggs and fish</li><li>Fruit, vegetables and potatoes, sweet potatoes and rice.</li><li>Dairy if tolerated (yoghurt, cheese, milk)</li><li>Nutritious fats: olive oil, butter, ghee, avocado</li><li>Cooking with olive oil, butter or ghee</li></ul></div>
    <div class="plain"><h4>What We Minimise</h4><ul><li>Ultra-processed foods and ready meals</li><li>Heavily refined grains and white flour products</li><li>Refined vegetable and seed oils (sunflower, soybean)</li><li>Frequently deep-fried foods</li><li>Excess added sugars and sweetened drinks</li></ul></div>
  </div>
  <p><b>The goal is simple: quality ingredients, sensible portions and less reliance on heavily processed foods.</b></p>
  <p style="margin:12px 0 6px"><b>SCIENTIFIC REFERENCES | CONTROLLED HUMAN TRIALS</b></p>
  <ol style="padding-left:20px">
    <li>Van Vliet et al. (2017). Whole eggs and post-exercise muscle protein synthesis. <a href="https://doi.org/10.3945/ajcn.117.159855">https://doi.org/10.3945/ajcn.117.159855</a></li>
    <li>Hartman et al. (2007). Milk consumption and muscle growth during resistance training. <a href="https://doi.org/10.1093/ajcn/86.2.373">https://doi.org/10.1093/ajcn/86.2.373</a></li>
    <li>Appel et al. (1997). Fruit- and vegetable-rich dietary patterns and blood pressure. <a href="https://doi.org/10.1056/NEJM199704173361601">https://doi.org/10.1056/NEJM199704173361601</a></li>
    <li>Hall et al. (2019). Ultra-processed diets, calorie intake and weight gain. <a href="https://doi.org/10.1016/j.cmet.2019.05.008">https://doi.org/10.1016/j.cmet.2019.05.008</a></li>
  </ol>
  <span class="label">✓ Certified by Nutrition Coaches</span>`));

  pages.push(page(`<h1>Your Personal Calorie<br>and Macro Targets</h1>
  <p>${esc(x.targetsIntro)}</p>
  <div class="stats">
    <div class="stat"><div class="num">${t.targetKcal}</div><h4>Daily Calories</h4><p>${esc(x.caloriesStatLine)}</p></div>
    <div class="stat"><div class="num">${t.protein}g</div><h4>Protein</h4><p>${t.protein}g daily to support muscle and keep meals satisfying.</p></div>
    <div class="stat"><div class="num">${t.carbs}g</div><h4>Carbohydrates</h4><p>${t.carbs}g daily to fuel training and daily activity.</p></div>
    <div class="stat"><div class="num">${t.fat}g</div><h4>Fat</h4><p>${esc(x.fatStatLine)}</p></div>
  </div>
  <h4>Suggested Daily Meal Structure</h4>
  <div class="arrows" style="grid-template-columns:repeat(${t.meals.length}, 1fr)">
    ${t.meals.map(() => '<div class="arrow"></div>').join('')}
    ${t.meals.map((m) => `<div class="arrow-text"><h4>${esc(m.label)}</h4><p>~${m.kcal} calories · ${esc(x.mealLine(m.slot))}</p></div>`).join('')}
  </div>`));

  if (x.n === 3) {
    pages.push(page(`<h1>Breakfast Options — About ${x.kcalOf('breakfast')} kcal Each</h1>
  <p class="intro">${esc(x.breakfastIntro)}</p>
  <div class="grid">${cards('breakfast')}</div>`, 'recipes'));
  }

  pages.push(page(`<h1>Meal Examples — Lunch</h1>
  <p class="intro">${esc(x.lunchIntro[0])}<b>${esc(x.lunchIntro[1])}</b>${esc(x.lunchIntro[2])}</p>
  <div class="aside"><span>🗒</span><p>These are examples and ideas for fun, varied meals throughout your journey — <b>no need to strictly follow them.</b> Use them as inspiration and options that fit your structure.</p></div>
  <div class="grid">${cards('lunch')}</div>`, 'recipes'));

  pages.push(page(`<h1>Meal Examples — Dinner</h1>
  <p class="intro">${esc(x.dinnerIntro)}</p>
  <div class="grid">${cards('dinner', 'Dinner — ')}</div>`, 'recipes'));

  pages.push(page(`<h1>Your Dietary Notes</h1>
  <p>${esc(x.notesIntro)}</p>
  <div class="sidebox"><h4>Food Priorities</h4><p>${esc(x.foodPriorities)}</p></div>
  <div class="sidebox"><h4>${esc(x.mealsCardTitle)}</h4><p>${esc(x.mealsCardText)}</p></div>
  <div class="sidebox"><h4>Hydration</h4><p>Aim for a minimum of 2.5 litres of water daily, increasing on training days. Herbal teas and sparkling water count. Avoid sugary drinks and excessive caffeine.</p></div>
  <div class="callout mint"><p>It is Crucial to Avoid Snacking, focusing on nutrient dense satiating foods is the main goal</p></div>
  <div class="callout red"><p>Make sure you've eaten before coming to ${BRAND}, and stay hydrated.</p></div>`));

  pages.push(page(`<h1>The 15-Minute<br>Whole-Food System</h1>
  <p>Healthy eating doesn't have to be complicated. Build your meals around meat, fish or eggs, with fruit, vegetables and other whole foods. Avoid processed foods, artificial sweeteners and seed oils.</p>
  <div class="joined">
    <div><h4>Protein</h4><p>${esc(x.proteinBox)}</p></div>
    <div><h4>Carbohydrates</h4><p>Any Fruit you enjoy - Potatoes - Sweet potatoes - Fruit such as bananas - berries - apple or orange</p></div>
    <div><h4>Vegetables and Fats</h4><p>${esc(x.fatsBox)}</p></div>
  </div>
  <div class="cols" style="margin-top:6px">
    <div class="tint"><h4>Weekly Shopping Tips</h4><ul><li>Buy steak, lean mince, chicken and fish in bulk and freeze in portions</li><li>Keep eggs, tinned fish and fresh fruit handy</li><li>Cook potatoes and sweet potatoes ahead; cool promptly and refrigerate</li><li>Pre-wash and chop vegetables for quick access</li></ul></div>
    <div class="plain"><h4>Meal Prep in 30 Minutes</h4><ul><li>Cook chicken or lean mince and refrigerate in portions</li><li>Boil small potato pieces or microwave sweet potatoes</li><li>Roast peppers, courgette and carrots with 10g olive oil</li><li>Hard-boil 6 eggs for quick snacks and salads</li></ul></div>
  </div>
  <div class="callout ink"><p>Choosing nutrient dense whole foods is crucial, eliminating processed food is the goal of this meal plan.</p></div>`));

  const steps: [string, string][] = [
    ['Weeks 1 to 2', 'Build the routine and hit your protein every day.'],
    ['Weeks 3 to 4', x.roadmapMeals],
    ['Month 2', `Review your Visbody scan with your ${BRAND} coaches.`],
    ['Month 3', 'Eating whole foods is becoming a habit. Review your Visbody scan and keep going!'],
    ['Month 4+', `Keep your routine going, keep building strength and muscle, and check in with your ${BRAND} coaches and Visbody scan.`],
  ];
  pages.push(page(`<h1>Your Roadmap</h1>
  <div class="timeline"><div class="spine"></div><div class="tl-grid">
    ${steps.map(([h, s], i) => `<div class="step ${i % 2 ? 'r' : 'l'}" style="grid-row:${i + 1} / span 2"><span class="tick"></span><span class="n">${i + 1}</span><h4>${esc(h)}</h4><p>${esc(s)}</p></div>`).join('')}
  </div></div>
  <div class="outline3">
    <div><h4>Progress Tracking</h4><p>The Visbody scan at ${BRAND} is your main way to track progress, along with strength and energy in training.</p></div>
    <div><h4>Realistic Adjustments</h4><p>If progress stalls, review your portions and routine with your ${BRAND} coaches before changing your plan.</p></div>
    <div><h4>Maintenance and Independence</h4><p>The goal is to understand your body well enough to manage your nutrition confidently without a plan.</p></div>
  </div>
  <div class="callout mint"><p>Always be active, getting daily activity in is crucial.</p></div>`));

  pages.push(page(`<h1>You Have Everything You Need</h1>
  <p>This plan is your starting point, not a rigid rulebook. Real progress comes from showing up consistently, making mostly good choices, and adjusting when life gets in the way. Every meal that aligns with your goals is a step forward.</p>
  <p style="margin-top:42px">Trust the process. Nourish your body with whole, real foods.</p>
  <div class="box"><h4>Your Daily Mantra</h4><p>Progress over perfection. Consistency over intensity. One meal at a time.</p></div>
  <div class="box"><h4>${brand} Training</h4><p>Report any feedback and progress to your <b class="red">${BRAND}</b> coaches.</p></div>
  <div class="quote"><p><b>This plan was created by <span class="teal">Vitality</span> in partnership with ${brand}.</b></p></div>
  <div class="btns">
    <a class="btn" style="background:var(--teal)" href="https://www.vitalitymalta.com">Visit Vitality</a>
    <a class="btn" style="background:var(--alert)" href="https://ironbodyfit.com/mt/">Visit IBF</a>
  </div>`, 'closing'));

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(planTitle(p.fullName))}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>${pages.join('\n')}</body></html>`;
}
