// Browser alerts and the "answered" chime. No audio files and no network: pure Web Audio oscillators.
// Every entry point swallows its own errors, so a blocked autoplay or notification can never break the page.

export type AlertState = "unsupported" | NotificationPermission;

export function alertState(): AlertState {
  try {
    return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
  } catch {
    return "unsupported";
  }
}

// Must run from a click. Handles both the promise form and Safari's older callback form.
export async function requestAlerts(): Promise<AlertState> {
  if (alertState() === "unsupported") return "unsupported";
  try {
    const result = await new Promise<NotificationPermission>((resolve, reject) => {
      const maybe = window.Notification.requestPermission(resolve);
      if (maybe && typeof maybe.then === "function") maybe.then(resolve, reject);
    });
    return result;
  } catch {
    return alertState();
  }
}

export function notifyAnswered(body: string, tag: string, clarify = false): void {
  try {
    if (alertState() !== "granted") return;
    const n = new Notification(clarify ? "New reply" : "Grill answered!", { body, tag });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* Some mobile browsers only allow notifications from a service worker. The banner still shows. */ }
}

let audio: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audio) return audio;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audio = new Ctor();
  return audio;
}

// Call from any click or key press so the chime is allowed to play later from a timer.
export function primeAudio(): void {
  try {
    const ac = context();
    if (ac && ac.state === "suspended") void ac.resume().catch(() => {});
  } catch { /* no audio on this device */ }
}

// Three soft rising notes (G5, C6, E6), about one second in total.
export function playChime(): void {
  try {
    const ac = context();
    if (!ac) return;
    const asked = Date.now();
    const ring = () => {
      // If the browser held the context until a later click, skip the chime instead of playing it late.
      if (ac.state !== "running" || Date.now() - asked > 1500) return;
      const master = ac.createGain();
      master.gain.value = 0.14;
      master.connect(ac.destination);
      const start = ac.currentTime + 0.03;
      const notes: [number, number][] = [[783.99, 0], [1046.5, 0.13], [1318.51, 0.26]];
      notes.forEach(([freq, at], i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, start + at);
        gain.gain.exponentialRampToValueAtTime(1, start + at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.7);
        osc.connect(gain);
        gain.connect(master);
        osc.start(start + at);
        osc.stop(start + at + 0.75);
        if (i === notes.length - 1) osc.onended = () => { try { master.disconnect(); } catch { /* already gone */ } };
      });
    };
    if (ac.state === "running") ring();
    else void ac.resume().then(ring).catch(() => {});
  } catch { /* autoplay blocked or no audio: the banner and title still tell the story */ }
}
