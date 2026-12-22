/**
 * The two dice. Lying still they are flat: only the top, with its value. While
 * they roll each is a cube that is thrown, tumbles, bounces and settles
 * (diceTumble.ts), played by the browser's Web Animations (dieKeyframes.ts).
 * A roll starts and ends looking exactly like the flat die, so nothing jumps
 * when one takes the other's place. The look is in styles.css, and each
 * theme's in its own style sheet.
 */
import { useLayoutEffect, useRef, useState } from "react";
import type { DiceRoll } from "@game/shared";
import { FACES, FACE_TURNS, SIDE, type DieTumble, type Tumble } from "./diceTumble.js";
import { cubeTransform, dieKeyframes, restShadow, rotate3d, shade } from "./dieKeyframes.js";

/** Which cells of a 3×3 grid have a pip, for each face. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const pips = (value: number) =>
  Array.from({ length: 9 }, (_, cell) => <span key={cell} className={PIPS[value]?.includes(cell) ? "pip" : undefined} />);

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function FlatDie({ value }: { value: number }) {
  return (
    <div className="die" data-pips={value} role="img" aria-label={`Die showing ${value}`}>
      {pips(value)}
    </div>
  );
}

/** The cube, from the first frame of its roll to the last; `onStop` when it has come to rest. */
function RollingDie({ tumble, onStop }: { tumble: DieTumble; onStop: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const stop = useRef(onStop);
  stop.current = onStop;

  // Before the first paint, so the cube never shows anything but its first frame.
  useLayoutEffect(() => {
    const element = root.current;
    if (!element || typeof element.animate !== "function" || reducedMotion()) {
      stop.current();
      return;
    }
    const keyframes = dieKeyframes(tumble);
    const timing: KeyframeAnimationOptions = { duration: tumble.ms, easing: "linear", fill: "forwards" };
    const part = (selector: string) => element.querySelector<HTMLElement>(selector)!;
    const animations = [
      part(".die__cube").animate(keyframes.cube, timing),
      part(".die__rest").animate(keyframes.rest, timing),
      part(".die__cast").animate(keyframes.cast, timing),
      ...FACES.map((face) => part(`.die__face--${face} .die__shade`).animate(keyframes.shades[face]!, timing)),
    ];
    let current = true;
    animations[0]!.finished.then(
      () => current && stop.current(),
      () => {}, // cancelled: a newer roll or the page closed
    );
    return () => {
      current = false;
      animations.forEach((animation) => animation.cancel());
    };
  }, [tumble]);

  // Drawn at the first frame: lying still, on the number it showed before.
  const first = tumble.frames[0]!;
  return (
    <div ref={root} className="die die--rolling" role="img" aria-label="Die rolling">
      <div className="die__rest" style={{ opacity: restShadow(first.z) }} />
      <div className="die__cast" style={{ opacity: 0 }} />
      <div className="die__cube" style={{ transform: cubeTransform(first) }}>
        {FACES.map((face) => (
          <div key={face} className={`die__face die__face--${face}`} data-pips={face} style={{ transform: `${rotate3d(FACE_TURNS[face]!)} translateZ(${SIDE / 2}em)` }}>
            {pips(face)}
            <span className="die__shade" style={{ opacity: shade(first.turn, face) }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The roll a die is in, given the one it was in and the one it is told of now
 * (undefined once the game moves on). The game moves on by a clock of its own,
 * which can be a little ahead of the page on a slow phone: the die then still
 * finishes its roll, unless it must show another number.
 */
export function rollToShow(current: DieTumble | undefined, told: DieTumble | undefined, value: number): DieTumble | undefined {
  return told ?? (current?.to === value ? current : undefined);
}

function Die({ value, tumble }: { value: number; tumble?: DieTumble }) {
  const [current, setCurrent] = useState<DieTumble>();
  // The roll this die has finished: it lies still while the other may still be rolling.
  const [stopped, setStopped] = useState<DieTumble>();
  const roll = rollToShow(current, tumble, value);
  if (roll !== current) setCurrent(roll);
  if (!roll || roll === stopped) return <FlatDie value={value} />;
  return <RollingDie tumble={roll} onStop={() => setStopped(roll)} />;
}

/** `tumble` is how they are moving, or null once the roll is over. `onTap`: on a phone, a tap on the dice rolls them. */
export function Dice({ dice, tumble, onTap }: { dice: DiceRoll; tumble: Tumble | null; onTap?: () => void }) {
  const both = (
    <>
      <Die value={dice[0]} tumble={tumble?.[0]} />
      <Die value={dice[1]} tumble={tumble?.[1]} />
    </>
  );
  if (onTap) {
    return (
      <button type="button" className="dice dice--tap" aria-label="Roll the dice" onClick={onTap}>
        {both}
      </button>
    );
  }
  return <div className="dice">{both}</div>;
}
