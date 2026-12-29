// The sound when a cooking or rest timer ends. Phones only allow sound after a
// tap, so openBell() is called by the tap that starts the timer.
let audio: AudioContext | null = null;

export function openBell() {
  try { audio ??= new AudioContext(); audio.resume().catch(() => {}); } catch { /* no sound on this device: the screen still says when time is up */ }
}

/** Three short notes and a buzz. */
export function ring() {
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  const a = audio;
  if (!a) return;
  a.resume().catch(() => {});
  [0, 0.35, 0.7].forEach((at) => {
    const [osc, gain] = [a.createOscillator(), a.createGain()];
    osc.frequency.value = 880;
    const t = a.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  });
}
