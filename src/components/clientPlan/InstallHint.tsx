import { useState, useSyncExternalStore } from 'react';
import { CloseButton, Sheet } from './parts';
import styles from './plan.module.css';

const SEEN = 'plan-home-screen';
const never = () => () => {};
const readable = () => { try { return localStorage.getItem(SEEN) !== '1'; } catch { return false; } };
/** Phones only, not when it's already opened from the home screen, and not once they've closed it. */
const wanted = () => /iPhone|iPad|iPod|Android/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches && !(navigator as { standalone?: boolean }).standalone && readable();

/** How to keep the plan on the phone like an app. */
export default function InstallHint() {
  const show = useSyncExternalStore(never, wanted, () => false);
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);
  if (!show || gone) return null;
  const done = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* private browsing: it just shows again */ } setOpen(false); setGone(true); };
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const steps = iphone
    ? ['Open this page in Safari.', 'Tap the Share button, the square with an arrow.', 'Tap “Add to Home Screen”, then “Add”.']
    : ['Open this page in Chrome.', 'Tap the three dots at the top.', 'Tap “Add to Home screen”, then confirm.'];
  return (
    <section className={styles.install}>
      <div><h2>Keep it <em>one tap away</em></h2><p>Put your plan on your phone, next to your other apps.</p></div>
      <div className={styles.acts}><button onClick={() => setOpen(true)}>Show me how</button><button onClick={done}>No thanks</button></div>
      {open && (
        <Sheet label="Put it on your phone" onClose={() => setOpen(false)} className={styles.other}>
          <CloseButton onClick={() => setOpen(false)} />
          <form onSubmit={(e) => { e.preventDefault(); done(); }}>
            <h2>Put it on <em>your phone</em></h2>
            <ol className={styles.method}>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <div className={styles.acts}><button className={styles.primary}>Done</button></div>
          </form>
        </Sheet>
      )}
    </section>
  );
}
