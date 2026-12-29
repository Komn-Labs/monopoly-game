/**
 * Plays the game's sounds (`sounds.ts` says what they are), the police
 * van's siren and engine and the jailer's steps and chains, and remembers in the browser whether sound is on. They are made with
 * the Web Audio API, so there are no sound files.
 *
 * A browser allows no sound before the player has clicked or pressed a key on
 * the page. Until then sounds are dropped, not saved up: after a reload the
 * first click must not play everything that was missed.
 */
import type { Tumble } from "./diceTumble.js";
import type { JailerTrip } from "./jailer.js";
import { SOUNDS, Spacing, dieKnock, type SoundName, type SoundPart } from "./sounds.js";

const SOUND_KEY = "boardGame.sound";

/** The choice made on this page, for a browser that can't save it. */
let chosen: boolean | null = null;

export function soundOn(): boolean {
  if (chosen !== null) return chosen;
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Off is at once, for what is playing too. On is heard, so the player knows how loud it is. */
export function setSoundOn(on: boolean): void {
  chosen = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Not saved; it still applies until the page is closed.
  }
  if (on) playSound("turn");
  else hush();
}

let context: AudioContext | null = null;
/** Everything goes through this, so that `hush` can silence what is already on its way. */
let out: GainNode | null = null;
let spacing = new Spacing();
let noise: AudioBuffer | null = null;

/** A sound the browser lets through later than this is dropped: its moment has passed. */
const LATE_MS = 300;

/**
 * Runs `make` with the audio ready to play, or not at all: not with the sound
 * off, without audio in the browser, or before it allows any.
 */
function withAudio(make: (audio: AudioContext, out: GainNode) => void): void {
  if (!soundOn() || typeof AudioContext === "undefined") return;
  const run = (audio: AudioContext) => {
    if (!out) {
      out = audio.createGain();
      out.connect(audio.destination);
    }
    make(audio, out);
  };
  const failed = (error: unknown) => console.warn("No sound:", error);
  try {
    context ??= new AudioContext();
    const audio = context;
    if (audio.state === "running") return run(audio);
    const asked = performance.now();
    audio.resume().then(() => {
      if (soundOn() && performance.now() - asked < LATE_MS) run(audio);
    }).catch(failed);
  } catch (error) {
    failed(error);
  }
}

/** Call on a click or key: some browsers start the audio only inside one, and online a sound can come long after it. */
export function wakeSound(): void {
  withAudio(() => {});
}

/** Stops every sound, also those still to come (the rest of a dice roll). */
export function hush(): void {
  if (context && out) {
    const old = out;
    const now = context.currentTime;
    old.gain.setValueAtTime(1, now);
    old.gain.linearRampToValueAtTime(0, now + 0.03);
    setTimeout(() => old.disconnect(), 100);
  }
  out = null;
  spacing = new Spacing();
}

/** One second of noise, made once. */
function noiseOf(audio: BaseAudioContext): AudioBuffer {
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** Puts a sound's parts on the audio's clock, starting at `start`. */
export function schedule(audio: BaseAudioContext, to: AudioNode, parts: readonly SoundPart[], start: number): void {
  for (const part of parts) {
    const from = start + part.at;
    const end = from + part.length;
    const volume = audio.createGain();
    // A very short rise, so it doesn't click, then dying away like something struck.
    volume.gain.setValueAtTime(0, from);
    volume.gain.linearRampToValueAtTime(part.volume, from + 0.004);
    volume.gain.exponentialRampToValueAtTime(0.0005, end);
    volume.connect(to);

    let source: AudioScheduledSourceNode;
    let pitch: AudioParam;
    if (part.kind === "noise") {
      const puff = audio.createBufferSource();
      puff.buffer = noiseOf(audio);
      puff.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1;
      puff.connect(filter).connect(volume);
      source = puff;
      pitch = filter.frequency;
    } else {
      const tone = audio.createOscillator();
      tone.type = part.kind;
      tone.connect(volume);
      source = tone;
      pitch = tone.frequency;
    }
    pitch.setValueAtTime(part.pitch, from);
    if (part.slideTo) pitch.exponentialRampToValueAtTime(part.slideTo, end);
    source.start(from);
    source.stop(end);
  }
}

/** Plays a sound now, or `afterMs` from now. */
export function playSound(name: SoundName, afterMs = 0): void {
  withAudio((audio, to) => {
    const start = spacing.place(name, audio.currentTime + afterMs / 1000);
    if (start !== null) schedule(audio, to, SOUNDS[name], start);
  });
}

/** The dice: a knock each time one touches the table, softer each time, and as it drops over an edge. */
export function playDice(tumble: Tumble): void {
  withAudio((audio, to) => {
    tumble.forEach((die, i) => {
      // Two dice are never quite alike.
      const pitch = i === 0 ? 1 : 1.12;
      die.hits.forEach((ms, hit) => schedule(audio, to, dieKnock(0.65 ** hit, pitch), audio.currentTime + ms / 1000));
      die.drops.forEach((ms) => schedule(audio, to, dieKnock(0.35, pitch * 0.9), audio.currentTime + ms / 1000));
    });
  });
}

/** With reduced motion the dice don't roll: one knock as they show the number. */
export function playDiceDown(): void {
  withAudio((audio, to) => {
    schedule(audio, to, dieKnock(0.8, 1), audio.currentTime);
    schedule(audio, to, dieKnock(0.6, 1.12), audio.currentTime + 0.07);
  });
}

/** The police van as it is heard, while it is out (`startVanSound`), or the jailer (`startJailerSound`). */
export interface VanSound {
  /** It drives (true), or stands and waits with its engine idling (false). */
  drive(moving: boolean): void;
  /** Fades it all out. */
  stop(): void;
}

/** The engine's buzz and how fast it beats, driving and idling; and the road's hiss while it drives. */
const ENGINE = { drive: { pitch: 58, beat: 16, road: 0.03 }, idle: { pitch: 34, beat: 9, road: 0 } } as const;

/**
 * Start the police van's sound: its siren, a quiet tone rising and falling, and
 * its engine, a low buzz beating like a motor, with the hiss of the road while it
 * drives. It starts driving. Returns what changes and stops it.
 */
export function startVanSound(): VanSound {
  let stopped = false;
  let moving = true;
  let heard: VanSound | null = null;
  withAudio((audio, to) => {
    if (stopped) return;
    const now = audio.currentTime;
    // Everything goes through this, which fades it in and out.
    const all = audio.createGain();
    all.gain.setValueAtTime(0, now);
    all.gain.linearRampToValueAtTime(1, now + 0.2);
    all.connect(to);

    const siren = audio.createOscillator();
    siren.type = "triangle";
    siren.frequency.value = 850;
    // A slow wobble moves the pitch up and down by 250 Hz.
    const wobble = audio.createOscillator();
    wobble.frequency.value = 0.9;
    const wobbleDepth = audio.createGain();
    wobbleDepth.gain.value = 250;
    wobble.connect(wobbleDepth).connect(siren.frequency);
    const sirenVolume = audio.createGain();
    sirenVolume.gain.value = 0.05;
    siren.connect(sirenVolume).connect(all);

    const engine = audio.createOscillator();
    engine.type = "sawtooth";
    const engineTone = audio.createBiquadFilter();
    engineTone.type = "lowpass";
    engineTone.frequency.value = 420;
    const engineVolume = audio.createGain();
    engineVolume.gain.value = 0.035;
    // The motor's beat: the engine's volume goes up and down this fast.
    const beat = audio.createOscillator();
    const beatDepth = audio.createGain();
    beatDepth.gain.value = 0.015;
    beat.connect(beatDepth).connect(engineVolume.gain);
    engine.connect(engineTone).connect(engineVolume).connect(all);

    const road = audio.createBufferSource();
    road.buffer = noiseOf(audio);
    road.loop = true;
    const roadTone = audio.createBiquadFilter();
    roadTone.type = "lowpass";
    roadTone.frequency.value = 300;
    const roadVolume = audio.createGain();
    road.connect(roadTone).connect(roadVolume).connect(all);

    const sources = [siren, wobble, engine, beat, road];
    for (const source of sources) source.start(now);
    const glide = (param: AudioParam, value: number) => {
      const at = audio.currentTime;
      param.cancelScheduledValues(at);
      param.setValueAtTime(param.value, at);
      param.linearRampToValueAtTime(value, at + 0.25);
    };
    heard = {
      drive: (driving) => {
        const engineIs = driving ? ENGINE.drive : ENGINE.idle;
        glide(engine.frequency, engineIs.pitch);
        glide(beat.frequency, engineIs.beat);
        glide(roadVolume.gain, engineIs.road);
      },
      stop: () => {
        glide(all.gain, 0);
        for (const source of sources) source.stop(audio.currentTime + 0.3);
      },
    };
    heard.drive(moving);
  });
  return {
    drive: (driving) => {
      if (driving === moving) return;
      moving = driving;
      heard?.drive(driving);
    },
    stop: () => {
      stopped = true;
      heard?.stop();
    },
  };
}

/** The bell tolls this often while the jailer is out. */
const TOLL_MS = 1700;

/** What is heard of the jailer's trip, and when: each landing, the chain on the way back, the shackles and the bell. `still`: he only stands there (reduced motion). */
export function jailerSounds(trip: JailerTrip, still: boolean): Array<{ name: SoundName; at: number }> {
  const heard: Array<{ name: SoundName; at: number }> = [{ name: "shackles", at: trip.shackles }];
  for (let at = 0; at < trip.ms; at += TOLL_MS) heard.push({ name: "toll", at });
  if (still) return heard;
  for (const { end } of trip.hops) heard.push({ name: "tramp", at: end });
  for (const { end } of trip.prisoner) heard.push({ name: "chains", at: end });
  return heard;
}

/** Start the jailer's sounds, for his whole trip (jailer.ts). The gate that shuts at its end is the event's own sound ("jail"). */
export function startJailerSound(trip: JailerTrip, still: boolean): VanSound {
  let stopped = false;
  let quieten: (() => void) | null = null;
  withAudio((audio, to) => {
    if (stopped) return;
    const all = audio.createGain();
    all.connect(to);
    for (const { name, at } of jailerSounds(trip, still)) schedule(audio, all, SOUNDS[name], audio.currentTime + at / 1000);
    quieten = () => {
      all.gain.setValueAtTime(1, audio.currentTime);
      all.gain.linearRampToValueAtTime(0, audio.currentTime + 0.3);
      setTimeout(() => all.disconnect(), 400);
    };
  });
  return {
    // His steps are planned from the start.
    drive: () => {},
    stop: () => {
      stopped = true;
      quieten?.();
    },
  };
}
