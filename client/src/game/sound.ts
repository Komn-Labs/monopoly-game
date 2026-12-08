/**
 * Sound: the police siren, the winning tune, and whether sound is on (saved in
 * the browser).
 * Sounds are made with the Web Audio API, so there are no sound files.
 * Step 8.3 adds the other sounds.
 */
const SOUND_KEY = "boardGame.sound";

export function soundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Not saved; it still applies until the page is closed.
  }
}

let context: AudioContext | null = null;

/**
 * Start a police siren: a quiet tone rising and falling. Returns a function
 * that fades it out. Silent when sound is off or the browser has no audio.
 */
export function startSiren(): () => void {
  if (!soundOn() || typeof AudioContext === "undefined") return () => {};
  try {
    context ??= new AudioContext();
    void context.resume();
    const audio = context;
    const now = audio.currentTime;

    const tone = audio.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = 850;
    // A slow wobble moves the pitch up and down by 250 Hz.
    const wobble = audio.createOscillator();
    wobble.frequency.value = 0.9;
    const depth = audio.createGain();
    depth.gain.value = 250;
    wobble.connect(depth).connect(tone.frequency);

    const volume = audio.createGain();
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(0.05, now + 0.2);
    tone.connect(volume).connect(audio.destination);
    tone.start(now);
    wobble.start(now);

    return () => {
      const end = audio.currentTime;
      volume.gain.cancelScheduledValues(end);
      volume.gain.setValueAtTime(volume.gain.value, end);
      volume.gain.linearRampToValueAtTime(0, end + 0.25);
      tone.stop(end + 0.3);
      wobble.stop(end + 0.3);
    };
  } catch (error) {
    console.warn("No siren:", error);
    return () => {};
  }
}

/** A short rising tune for the winner. Silent when sound is off or the browser has no audio. */
export function playFanfare(): void {
  if (!soundOn() || typeof AudioContext === "undefined") return;
  try {
    context ??= new AudioContext();
    void context.resume();
    const audio = context;
    // C, E, G, then a longer high C.
    [523, 659, 784, 1047].forEach((frequency, i) => {
      const start = audio.currentTime + i * 0.14;
      const length = i === 3 ? 0.6 : 0.16;
      const tone = audio.createOscillator();
      tone.type = "triangle";
      tone.frequency.value = frequency;
      const volume = audio.createGain();
      volume.gain.setValueAtTime(0.09, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + length);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + length);
    });
  } catch (error) {
    console.warn("No fanfare:", error);
  }
}
