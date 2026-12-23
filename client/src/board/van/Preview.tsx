/**
 * A page to watch the police van (http://localhost:5173/van.html while `npm run dev`
 * runs): send it to fetch a player from Go to Jail or from any card tile, at full
 * speed or slowly, past other players who step aside, and see every picture of its
 * sheet. Not part of the built game.
 */
import { useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { BOARD, JAIL_INDEX, PLAYER_COLORS, createGame } from "@game/shared";
import { Board } from "../Board.js";
import { LookOf } from "../../themes/ThemeRoot.js";
import { DRIVE_FRAMES, VAN_COLUMNS, VAN_ROWS, VAN_SHEET_ROWS, vanTrip, type VanState, type VanStep } from "../../game/policeVan.js";
import { startVanSound, wakeSound } from "../../game/sound.js";
import sheet from "./van.webp?url";
import "../../styles.css";
import "../../themes/city/city.css";
import "../../dog/preview.css";

/** Ann is the one taken; the others stand on the van's way to Go to Jail, to see them step aside. */
const WAITING: Record<string, number> = { Ben: 15, Cas: 25, Dan: 25, Eve: 20 };
const PLAYERS = createGame({ players: ["Ann", "Ben", "Cas", "Dan", "Eve"].map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!.value })) }).players.map(
  (p) => ({ ...p, position: WAITING[p.id] ?? 0 }),
);
const TAKEN = PLAYERS[0]!.id;

/** Where it can fetch someone from: the Go to Jail tile, and every tile with a card. */
const PICKUPS = BOARD.filter((tile) => tile.type === "goToJail" || tile.type === "chance" || tile.type === "chest").map((tile) => tile.index);

const SPEEDS = [
  ["As in the game", 1],
  ["Slowly", 4],
  ["Very slowly", 12],
] as const;

const ROW_NAMES = Object.fromEntries(Object.entries(VAN_ROWS).map(([name, row]) => [row, name]));
const FRAMES: Record<number, number> = { [VAN_ROWS.turn]: VAN_COLUMNS };
for (const [heading, count] of Object.entries(DRIVE_FRAMES)) FRAMES[VAN_ROWS[heading as keyof typeof DRIVE_FRAMES]] = count;

function Preview() {
  // Where Ann is, and whether she is in the cell (once the van has brought her).
  const [position, setPosition] = useState(0);
  const [jailed, setJailed] = useState(false);
  const [van, setVan] = useState<VanState | null>(null);
  const [slow, setSlow] = useState(1);
  const going = useRef(false);

  const fetchFrom = async (pickup: number) => {
    if (going.current) return;
    going.current = true;
    wakeSound();
    setJailed(false);
    setPosition(pickup);
    await new Promise((resolve) => setTimeout(resolve, 400));
    // Heard as in the game (playMove.ts): the engine idles while it waits, the tyres screech as a turn starts.
    const sound = startVanSound();
    const turning = (step?: VanStep) => !!step && step.moving && step.picture.row === VAN_ROWS.turn;
    let last: VanStep | undefined;
    for (const step of vanTrip(pickup, TAKEN)) {
      sound.drive(step.moving);
      if (turning(step) && last?.moving && !turning(last)) sound.skid();
      last = step;
      setVan({ position: step.position, picture: step.picture, carrying: step.carrying });
      await new Promise((resolve) => setTimeout(resolve, step.ms * slow));
    }
    sound.stop();
    setVan(null);
    setPosition(JAIL_INDEX);
    setJailed(true);
    going.current = false;
  };

  const button = (what: string, onClick: () => void, pressed?: boolean) => (
    <button key={what} type="button" disabled={van !== null && pressed === undefined} aria-pressed={pressed} onClick={onClick}>
      {what}
    </button>
  );
  return (
    <LookOf theme="city">
      <main className="dog-page">
        <Board players={PLAYERS.map((p) => (p.id === TAKEN ? { ...p, position, inJail: jailed } : p))} currentPlayerId={TAKEN} van={van}>
          <div className="dog-page__controls">
            <h1>The police van</h1>
            <p>{van ? `On ${BOARD[van.position]!.name}: ${ROW_NAMES[van.picture.row]} ${van.picture.frame}${van.carrying ? ", with Ann" : ""}` : jailed ? "Ann is in the Jail" : "In the Jail"}</p>
            <h2>Fetch Ann from</h2>
            <div>{PICKUPS.map((index) => button(`${BOARD[index]!.name} (${index})`, () => void fetchFrom(index)))}</div>
            <h2>Speed</h2>
            <div>{SPEEDS.map(([what, factor]) => button(what, () => setSlow(factor), slow === factor))}</div>
          </div>
        </Board>
        <section className="dog-page__motions">
          {Object.values(VAN_ROWS).flatMap((row) =>
            Array.from({ length: FRAMES[row]! }, (_, frame) => (
              <figure key={`${row} ${frame}`}>
                <span
                  className="van-page__frame"
                  style={
                    {
                      backgroundImage: `url("${sheet}")`,
                      backgroundSize: `${VAN_COLUMNS * 100}% ${VAN_SHEET_ROWS * 100}%`,
                      backgroundPosition: `${(frame / (VAN_COLUMNS - 1)) * 100}% ${(row / (VAN_SHEET_ROWS - 1)) * 100}%`,
                    } as CSSProperties
                  }
                />
                <figcaption>
                  {ROW_NAMES[row]} {frame}
                </figcaption>
              </figure>
            )),
          )}
        </section>
      </main>
    </LookOf>
  );
}

createRoot(document.getElementById("root")!).render(<Preview />);
