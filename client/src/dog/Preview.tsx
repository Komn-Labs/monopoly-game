/**
 * A page to watch the dog (http://localhost:5173/dog.html while `npm run dev`
 * runs), the cat (cat.html), Vaultor (vaultor.html) or Vesper (vesper.html): send it over the real board,
 * hear its footsteps as in a game, and see every motion by itself. The page says which on its root element
 * (data-piece). Not part of the built game.
 */
import { useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { BOARD, BOARD_SIZE, PLAYER_COLORS, WORDS, createGame, plainTileName } from "@game/shared";
import { Board } from "../board/Board.js";
import { TOKENS, type TokenName } from "../board/PlayerToken.js";
import { legMs, planWalk, type Step, type Travel } from "../board/travel.js";
import { playSound, wakeSound } from "../game/sound.js";
import { footstepsOf, type Motions } from "../themes/look.js";
import { LOOKS, LookOf } from "../themes/ThemeRoot.js";
import { stripOf as fourWayStrip } from "../fourWays/cast.js";
import { MOTIONS, ROWS, motionMs, stripOf, type Motion } from "./motions.js";
import { playTrip } from "./trip.js";
import "../styles.css";
import "../themes/city/city.css";
import "../themes/game.css";
import "./dog.css";
import "./preview.css";

/** The pieces with legs, each in the colour that has it. */
const WALKERS: readonly TokenName[] = ["dog", "cat", "vaultor", "vesper"];
const colorOf = (piece: TokenName) => PLAYER_COLORS[TOKENS.findIndex((token) => token.name === piece)]!.value;
const PLAYERS = createGame({ players: WALKERS.map((piece) => ({ id: piece, name: piece, color: colorOf(piece) })) }).players;
const root = document.getElementById("root")!;
const WATCHED = (WALKERS as readonly string[]).includes(root.dataset.piece ?? "") ? (root.dataset.piece as TokenName) : "dog";
const name = LOOKS.city.pieceName(WATCHED);
const motions = LOOKS.city.motions(WATCHED)!;

/** Every motion, by itself: its picture, which part of it, and how long once through takes. */
function gallery(of: Motions): { motion: string; sheet: string; columns: number; rows: number; row: number; frames: number; ms: number }[] {
  if (of.kind === "sideways") {
    return (Object.keys(MOTIONS) as Motion[]).map((motion) => ({ motion, sheet: of.sheet, columns: 8, rows: ROWS, ...stripOf(motion), ms: motionMs(motion) }));
  }
  const walks = (["down", "right", "up", "left"] as const).map((way) => `walk-${way}` as const);
  const turns = (["down-right", "right-up", "up-left", "left-down", "down-left", "right-down", "up-right", "left-up"] as const).map((turn) => `turn-${turn}` as const);
  const { cast } = of;
  return [...walks, ...turns, ...cast.idleMotions, ...(cast.breath ? ["breathe"] : [])].map((motion) => {
    const strip = fourWayStrip(cast, motion);
    const ms = motion === "breathe" ? cast.breath!.ms : strip.sheet === "idle" ? cast.idleMs : motion.startsWith("walk-") ? 2 * cast.tileMs : cast.turnMs;
    return { motion, ...cast.sheets[strip.sheet], row: strip.row, frames: strip.frames, sheet: strip.sheet === "walk" ? of.walk : of.idle, ms };
  });
}

/** Trips that show something: a start and a number of tiles. */
const SHOWS: readonly (readonly [what: string, from: number, steps: number])[] = [
  ["Walk the bottom left corner", 8, 4],
  ["Run the bottom left corner", 6, 9],
  ["Walk the top left corner", 18, 4],
  ["Run the top left corner", 16, 9],
  ["Walk the top right corner", 28, 4],
  ["Run the top right corner", 26, 9],
  ["Walk the bottom right corner", 38, 4],
  ["Run the bottom right corner", 36, 9],
  ["Walk up the left side", 12, 4],
  ["Walk down the right side", 32, 4],
];

function Preview() {
  const [position, setPosition] = useState(0);
  const [travel, setTravel] = useState<Travel | null>(null);
  const going = useRef(false);

  const go = async (from: number, steps: number) => {
    if (going.current) return;
    going.current = true;
    if (from !== position) {
      // Put on its starting tile first, so that only the trip itself is seen.
      setPosition(from);
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    // Its footsteps, as playMove.ts plays them in a game.
    wakeSound();
    const footsteps = footstepsOf(motions);
    let stepped = 0;
    let at = from;
    const footstep = () => footsteps.each[stepped++ % footsteps.each.length]!;
    if (footsteps.start) playSound(footsteps.start);
    const show = (leg: Step) => {
      if (leg.position !== at) {
        playSound(footstep());
        if (leg.corner) playSound(footstep(), legMs(leg) / 2);
      }
      at = leg.position;
      setPosition(leg.position);
      setTravel({ ...leg, playerId: WATCHED });
    };
    await playTrip(planWalk(motions, from, steps), show, () => false);
    setTravel(null);
    going.current = false;
  };
  const goRound = async () => {
    for (let side = 0, at = position; side < 4; side++, at = (at + 10) % BOARD_SIZE) await go(at, 10);
  };

  const button = (what: string, onClick: () => void) => (
    <button key={what} type="button" disabled={travel !== null} onClick={onClick}>
      {what}
    </button>
  );
  return (
    <LookOf theme="city">
      <main className="dog-page">
        <Board words={WORDS.city} players={PLAYERS.map((p) => (p.id === WATCHED ? { ...p, position } : p))} currentPlayerId={WATCHED} travel={travel}>
          <div className="dog-page__controls">
            <h1>{name.replace(/^the/, "The")}</h1>
            <p>
              On {plainTileName(position)}: {travel?.motion ?? "waiting"}
            </p>
            <h2>Go on from here</h2>
            <div>{Array.from({ length: 12 }, (_, i) => button(String(i + 1), () => void go(position, i + 1)))}</div>
            <div>
              {button("Back 3", () => void go(position, -3))}
              {button("Once round the board", () => void goRound())}
            </div>
            <h2>Show me</h2>
            <div>{SHOWS.map(([what, from, steps]) => button(what, () => void go(from, steps)))}</div>
          </div>
        </Board>
        <section className="dog-page__motions">
          {gallery(motions).map(({ motion, sheet, columns, rows, row, frames, ms }) => (
            <figure key={motion}>
              <span
                className="piece__frames walker walker--loops"
                style={
                  {
                    "--strip": `url("${sheet}")`,
                    "--columns": columns,
                    "--rows": rows,
                    "--row": row,
                    "--frames": frames,
                    "--first-frame": 0,
                    "--play-time": `${ms}ms`,
                  } as CSSProperties
                }
              />
              <figcaption>{motion}</figcaption>
            </figure>
          ))}
        </section>
      </main>
    </LookOf>
  );
}

createRoot(root).render(<Preview />);
