// What makes a Vitality plan one person's own: their answers about how they
// train, cook, shop and eat, turned into a short brief for the recipe writer.
// Only the Vitality form asks these questions, so Iron BodyFit plans have none
// of this. Allergies and health answers never go in here: they stay in the
// food rules and the coach's flags. Pure.
import type { Answers } from '@/lib/assessment/questions';
import { COOKING, COOKING_LINE, cookingFromAnswer } from './cooking';
import type { MealSlot } from './targets';

export type Personal = {
  /** One line per answer, for the recipe writer */
  brief: string[];
  /** Dishes they already make and like, e.g. "chicken stir-fry" */
  dishes: string[];
  usualTraining: 'morning' | 'midday' | 'evening' | null;
};

const text = (a: Answers, k: string) => (Array.isArray(a[k]) ? (a[k] as string[]).join(', ') : String(a[k] ?? '')).replace(/\s+/g, ' ').trim();

export const isVitalityForm = (a: Answers) => 'training_days' in a;

const TRAINING: Record<string, Personal['usualTraining']> = { 'Early morning': 'morning', Morning: 'morning', Midday: 'midday', Afternoon: 'evening', Evening: 'evening' };

// The form's 1 to 10 scale, two numbers per step
const CONFIDENCE = ['a beginner: very simple cooking, one or two pans, nothing technical', 'not very confident: keep the cooking simple', 'comfortable with everyday cooking', 'confident', 'very confident: more interesting techniques and flavours are welcome'];

export function personalFrom(a: Answers, read: { dishes: string[]; wishes: string[] }): Personal {
  const training = Number(text(a, 'training_days'));
  const confidence = CONFIDENCE[Math.ceil(Number(text(a, 'cooking_confidence')) / 2) - 1];
  const level = cookingFromAnswer(text(a, 'cooking_level'));
  const lines: [string, string | undefined][] = [
    ['Main goal', text(a, 'goal')],
    ['Training', training ? [`${training} days a week`, text(a, 'training_type'), text(a, 'training_time').toLowerCase()].filter(Boolean).join(', ') : ''],
    ['Work day', text(a, 'work_pattern')],
    ['Food style they asked for', text(a, 'diet') === 'No preference' ? '' : text(a, 'diet')],
    ['In the kitchen they are', confidence],
    [COOKING_LINE.slice(0, -2), level ? COOKING[level].write : ''],
    ['Batch cooking', text(a, 'meal_prep')],
    ['Cooking for', text(a, 'cooking_for')],
    ['Food budget', text(a, 'budget')],
    ['How strict they can be', text(a, 'strictness')],
    ['Dishes they already make and enjoy', read.dishes.join(', ')],
    ['Also keep in mind', read.wishes.join('; ')],
  ];
  return {
    brief: lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    dishes: read.dishes,
    usualTraining: TRAINING[text(a, 'training_time')] ?? null,
  };
}

const MEALS: Record<string, MealSlot> = { Breakfast: 'breakfast', Lunch: 'lunch', Dinner: 'dinner' };

/** Meals they ticked on the form that the plan doesn't have, for the coach to know about. */
export function mealsLeftOut(a: Answers, mealsPerDay: 2 | 3): string[] {
  const wanted = Array.isArray(a.meals_wanted) ? (a.meals_wanted as string[]) : [];
  return wanted.filter((m) => !MEALS[m] || (mealsPerDay === 2 && m === 'Breakfast'));
}
