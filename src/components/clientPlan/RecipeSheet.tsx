import type { ClientRecipe } from '@/lib/clientPlan/plan';
import { amount, CloseButton, num, Photo, Sheet } from './parts';
import styles from './plan.module.css';

export default function RecipeSheet({ recipe, label, onCook, onSwap, onClose }: {
  recipe: ClientRecipe; label: string; onCook: () => void; /** absent for days gone by */ onSwap?: () => void; onClose: () => void;
}) {
  const macros = [[num(recipe.kcal), 'kcal'], [`${recipe.protein} g`, 'protein'], [`${recipe.carbs} g`, 'carbs'], [`${recipe.fat} g`, 'fat']];
  return (
    <Sheet label={recipe.name} onClose={onClose} className={styles.recipe}>
      <CloseButton onClick={onClose} />
      <div className={styles.recipeScroll} key={recipe.key}>
        <div className={styles.recipePhoto}><Photo recipe={recipe} first alt={recipe.name} sizes="(min-width: 860px) 900px, 100vw" /></div>
        <div className={styles.recipeBody}>
          <p className={styles.slot}>{label}</p>
          <h2>{recipe.name}</h2>
          <dl className={styles.recipeMacros}>{macros.map(([v, l]) => <div key={l}><dd>{v}</dd><dt>{l}</dt></div>)}</dl>
          <div className={styles.recipeCols}>
            <section>
              <h3>Ingredients</h3>
              <ul className={styles.ingredients}>{recipe.ingredients.map((i) => <li key={i.name}><span>{i.name}</span><b>{amount(i.grams)}</b></li>)}</ul>
            </section>
            <section>
              <h3>Method</h3>
              <ol className={styles.method}>{recipe.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol>
            </section>
          </div>
        </div>
      </div>
      <div className={`${styles.acts} ${styles.recipeActs}`}>
        <button className={styles.primary} onClick={onCook}>Start cooking</button>
        {onSwap && <button onClick={onSwap}>Swap</button>}
      </div>
    </Sheet>
  );
}
