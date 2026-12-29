import type { ClientRecipe } from '@/lib/clientPlan/plan';
import { guidesFor } from '@/lib/clientPlan/howto';
import { PEOPLE, usePeople } from './onPhone';
import { amount, CloseButton, DishName, Icon, num, Photo, Sheet } from './parts';
import styles from './plan.module.css';

export default function RecipeSheet({ recipe, label, cost, use, onCook, onRate, onClose }: {
  recipe: ClientRecipe; label: string; /** what a plate costs at their shop, ready to show */ cost?: string | null;
  /** Opened from a list, not from a day: put it on the table first */ use?: { label: string; onUse: () => void }; onCook: () => void; onRate: (r: ClientRecipe['rating']) => void; onClose: () => void;
}) {
  const macros = [[num(recipe.kcal), 'kcal'], [`${recipe.protein} g`, 'protein'], [`${recipe.carbs} g`, 'carbs'], [`${recipe.fat} g`, 'fat']];
  const guides = guidesFor(recipe);
  const [people, setPeople] = usePeople();
  return (
    <Sheet label={recipe.name} onClose={onClose} className={styles.recipe}>
      <CloseButton onClick={onClose} />
      <div className={styles.recipeScroll} key={recipe.key}>
        <div className={styles.recipePhoto}><Photo recipe={recipe} first alt={recipe.name} sizes="(min-width: 860px) 900px, 100vw" tag /></div>
        <div className={styles.recipeBody}>
          <p className={styles.eyebrow}>{label}</p>
          <h2><DishName name={recipe.name} /></h2>
          {recipe.why && <p className={styles.why}><Icon name="heart" />{recipe.why}</p>}
          {recipe.kitchen && <p className={styles.why}><Icon name="heart" />{`From your kitchen. ${recipe.kitchen.toBuy.length ? `To buy: ${recipe.kitchen.toBuy.join(' and ')}. ` : ''}${recipe.kitchen.listed.length ? `On your shopping list: ${recipe.kitchen.listed.join(', ')}.` : recipe.kitchen.toBuy.length ? '' : 'You have everything.'}`}</p>}
          <dl className={styles.recipeMacros}>{macros.map(([v, l]) => <div key={l}><dd>{v}</dd><dt>{l}</dt></div>)}</dl>
          {recipe.minutes !== null && <p className={styles.plateCost}><Icon name="clock" /> About {recipe.minutes} minutes, start to finish</p>}
          {cost && <p className={styles.plateCost}>{cost}</p>}
          <p className={styles.rate}>
            <button aria-pressed={recipe.rating === 'love'} onClick={() => onRate(recipe.rating === 'love' ? null : 'love')}><Icon name="heart" />{recipe.rating === 'love' ? 'You love it' : 'Love it'}</button>
            <button aria-pressed={recipe.rating === 'no'} onClick={() => onRate(recipe.rating === 'no' ? null : 'no')}>Not for me</button>
          </p>
          <div className={styles.recipeCols}>
            <section>
              <h3>Ingredients</h3>
              <div className={styles.people} role="group" aria-label="How many people">
                <span>For {people} {people === 1 ? 'person' : 'people'}</span>
                <button aria-label="One person less" disabled={people === 1} onClick={() => setPeople(people - 1)}>−</button>
                <button aria-label="One person more" disabled={people === PEOPLE.at(-1)} onClick={() => setPeople(people + 1)}>+</button>
              </div>
              <ul className={styles.ingredients}>{recipe.ingredients.map((i) => <li key={i.name}><span>{i.name}</span><b>{amount(i.grams === null ? null : i.grams * people)}</b></li>)}</ul>
              {people > 1 && <p className={styles.note}>The calories above are for one plate. Bigger batches can take a little longer, so go by how the food looks.</p>}
            </section>
            <section>
              <h3>How to make it</h3>
              <ol className={styles.method}>{recipe.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol>
            </section>
          </div>
          {guides.length > 0 && (
            <section className={styles.guides}>
              <h3>New to cooking it?</h3>
              {guides.map((g) => <details key={g.key}><summary>How to cook {g.title.toLowerCase()}</summary><ol className={styles.method}>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol><p><b>It’s ready when:</b> {g.ready}</p></details>)}
            </section>
          )}
          {recipe.kitchen && <p className={styles.note}>Written by AI from the foods you ticked, then checked against your food rules. If you have an allergy, always read the packet too.</p>}
        </div>
      </div>
      <div className={`${styles.acts} ${styles.recipeActs}`}>
        {use
          ? <button className={styles.primary} onClick={use.onUse}>{use.label}<Icon name="arrow" /></button>
          : <button className={styles.primary} onClick={onCook}>Start cooking<Icon name="arrow" /></button>}
      </div>
    </Sheet>
  );
}
