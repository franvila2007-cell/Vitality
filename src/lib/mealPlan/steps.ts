// Cooking steps for a recipe. New plans store proper steps; older plans only
// have the method as one paragraph, which is split by sentence with no timers.
// A cooking time is never invented: minutes survive only when the step's own
// words say that number of minutes.
export type RecipeStep = { text: string; minutes: number | null };

/** Every whole-minute number the text states: "3–4 minutes" → 3, 4. */
export function minutesStated(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d+)(?:\s*(?:–|-|to)\s*(\d+))?[\s-]*(?:minutes?|mins?)\b/gi)) {
    out.push(Number(m[1]));
    if (m[2]) out.push(Number(m[2]));
  }
  return out;
}

/** Tidies proposed steps and drops any minutes the step's text doesn't state. */
export function cleanSteps(steps: RecipeStep[]): RecipeStep[] {
  return steps
    .map((s) => ({ text: s.text.trim(), minutes: s.minutes }))
    .filter((s) => s.text)
    .map((s) => ({ text: /[.!?]$/.test(s.text) ? s.text : `${s.text}.`, minutes: s.minutes && minutesStated(s.text).includes(s.minutes) ? s.minutes : null }));
}

export function splitMethod(method: string): RecipeStep[] {
  return method.trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((text) => ({ text: text.trim(), minutes: null })).filter((s) => s.text);
}

export function stepsOf(r: { method: string; steps?: RecipeStep[] }): RecipeStep[] {
  return r.steps?.length ? cleanSteps(r.steps) : splitMethod(r.method);
}
