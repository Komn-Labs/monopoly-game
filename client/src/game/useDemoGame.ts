/**
 * A local, single-browser stand-in for the real game, used while the interface
 * is built. Later the server will own this state and the client will only send
 * "roll" and animate what the server says happened.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BOARD,
  PASS_START_BONUS,
  advance,
  diceTotal,
  isDoubles,
  rollDice,
  type DiceRoll,
  type Player,
} from "@game/shared";
import { DEMO_PLAYERS } from "../demo.js";

export type TurnPhase = "idle" | "rolling" | "moving";

export interface LogEntry {
  id: number;
  text: string;
  color: string;
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ROLL_MS = 600;
const FLICKER_MS = 80;
const STEP_MS = 160;
const MAX_LOG = 8;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useDemoGame() {
  const [players, setPlayers] = useState<Player[]>(DEMO_PLAYERS);
  const [current, setCurrent] = useState(0);
  const [dice, setDice] = useState<DiceRoll>([1, 1]);
  const [phase, setPhase] = useState<TurnPhase>("idle");
  const [log, setLog] = useState<LogEntry[]>([]);

  // Refs let the async roll read up-to-date values and stop if the page unmounts.
  const playersRef = useRef(players);
  playersRef.current = players;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const logId = useRef(0);

  const addLog = useCallback((text: string, color: string) => {
    setLog((entries) => [{ id: ++logId.current, text, color }, ...entries].slice(0, MAX_LOG));
  }, []);

  const roll = useCallback(async () => {
    if (phase !== "idle") return;
    const player = playersRef.current[current];
    if (!player) return;
    const reduceMotion = prefersReducedMotion();

    // 1. Shake the dice, showing random faces, then settle on the real roll.
    setPhase("rolling");
    if (!reduceMotion) {
      for (let t = 0; t < ROLL_MS; t += FLICKER_MS) {
        setDice(rollDice());
        await wait(FLICKER_MS);
        if (!mounted.current) return;
      }
    }
    const result = rollDice();
    setDice(result);

    // 2. Hop the piece forward one tile at a time.
    setPhase("moving");
    const steps = diceTotal(result);
    let position = player.position;
    for (let i = 0; i < steps; i++) {
      if (!reduceMotion) {
        await wait(STEP_MS);
        if (!mounted.current) return;
      }
      const next = advance(position, 1);
      position = next.position;
      const bonus = next.passedStart ? PASS_START_BONUS : 0;
      setPlayers((ps) =>
        ps.map((p) => (p.id === player.id ? { ...p, position, cash: p.cash + bonus } : p)),
      );
      if (next.passedStart) addLog(`${player.name} passed Start and collected $${PASS_START_BONUS}`, player.color);
    }

    const tile = BOARD[position];
    addLog(`${player.name} rolled ${result[0]} + ${result[1]} and landed on ${tile?.name}`, player.color);

    // 3. Doubles: same player goes again. Otherwise, next player's turn.
    if (isDoubles(result)) {
      addLog(`Doubles! ${player.name} rolls again`, player.color);
    } else {
      setCurrent((c) => (c + 1) % playersRef.current.length);
    }
    setPhase("idle");
  }, [phase, current, addLog]);

  return { players, currentPlayer: players[current], dice, phase, log, roll };
}
