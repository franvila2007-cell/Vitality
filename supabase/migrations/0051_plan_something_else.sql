-- "I had something else" on the client's private plan page (src/lib/clientPlan/charge.ts).
-- Run this before deploying the code that reads these columns.
--
-- A meal is eaten as planned (eaten), or something else (other), never both.
-- RLS stays as in 0050: on, no policies, so only the server reads or writes.
alter table public.meal_plan_client_meals
  add column if not exists other text check (other in ('same', 'bigger', 'much_bigger', 'skipped')),
  add column if not exists other_note text check (length(other_note) <= 140),
  -- rough guess worked out by the server when it was logged, so a rebuilt plan doesn't change it
  add column if not exists other_kcal integer check (other_kcal >= 0);
alter table public.meal_plan_client_meals drop constraint if exists meal_plan_client_meals_one_answer;
alter table public.meal_plan_client_meals add constraint meal_plan_client_meals_one_answer check (not (eaten and other is not null));
