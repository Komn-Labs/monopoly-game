/**
 * A page to watch the dog (http://localhost:5173/dog.html while `npm run dev`
 * runs) or the cat (cat.html): send it over the real board, and see every motion
 * by itself. The page says which on its root element (data-piece). Not part of the
 * built game.
 */
import { useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { BOARD, BOARD_SIZE, PLAYER_COLORS, createGame } from "@game/shared";
import { Board } from "../board/Board.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { MOTIONS, ROWS, motionMs, stripOf, type Motion } from "./motions.js";
import { planTrip, playTrip, type Travel } from "./trip.js";
import catSheet from "../cat/cat.webp?url";
import dogSheet from "./dog.webp?url";
import "../styles.css";
import "../themes/city/city.css";
import "./dog.css";
import "./preview.css";

/** The dog is the piece of the first colour, the cat of the second. */
const PLAYERS = createGame({ players: ["Dog", "Cat"].map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!.value })) }).players;
const root = document.getElementById("root")!;
const [WATCHED, name, sheet] = root.dataset.piece === "cat" ? [PLAYERS[1]!.id, "cat", catSheet] : [PLAYERS[0]!.id, "dog", dogSheet];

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
    const show = (leg: Omit<Travel, "playerId">) => {
      setPosition(leg.position);
      setTravel({ ...leg, playerId: WATCHED });
    };
    await playTrip(planTrip(from, steps), show, () => false);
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
        <Board players={PLAYERS.map((p) => (p.id === WATCHED ? { ...p, position } : p))} currentPlayerId={WATCHED} travel={travel}>
          <div className="dog-page__controls">
            <h1>The {name}</h1>
            <p>
              On {BOARD[position]!.name}: {travel?.motion ?? "waiting"}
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
          {(Object.keys(MOTIONS) as Motion[]).map((motion) => (
            <figure key={motion}>
              <span
                className="piece__frames walker walker--loops"
                style={
                  {
                    "--strip": `url("${sheet}")`,
                    "--rows": ROWS,
                    "--row": stripOf(motion).row,
                    "--frames": stripOf(motion).frames,
                    "--first-frame": 0,
                    "--play-time": `${motionMs(motion)}ms`,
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
