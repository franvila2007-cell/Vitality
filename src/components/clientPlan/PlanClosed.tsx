import styles from './plan.module.css';

/** Shown for a wrong or turned-off link and for a plan that isn't approved. Never says which, and carries no brand. */
export default function PlanClosed({ className = '' }: { className?: string }) {
  return (
    <main className={`${styles.page} ${styles.closed} ${className}`}>
      <div>
        <h1>This link isn’t open</h1>
        <p>Your plan may have a new link. Send us a message on the chat where you got this one and we’ll send you a new one.</p>
      </div>
    </main>
  );
}
