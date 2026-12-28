/** Whole games for the tests, played by the bots' brain on the real engine: fast, and the same every time for the same seed. */
import {
  BOT_STYLES,
  PLAYER_COLORS,
  SERVER_ID,
  applyMove,
  newBotMemory,
  nextBotMove,
  nextRandom,
  rememberEvents,
  seedRng,
  startOnlineGame,
  type GameAction,
  type GameEvent,
  type GameStart,
  type GameState,
  type Move,
  type PlayerId,
} from "@game/shared";

/** The seats of a game: `people` first, then `bots`. */
export const seatsOf = (people: number, bots: number): GameStart["seats"] =>
  Array.from({ length: people + bots }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!.value, ...(i >= people ? { bot: true as const } : {}) }));

/** Asks the brain for every seat, until the game is over or `most` moves were made. `make` puts a move in the game and gives the state after it. */
export function playByBots(first: GameState, seed: string, make: (playerId: PlayerId, action: GameAction) => { state: GameState; events: GameEvent[] }, most = Infinity): GameState {
  const holder = { rng: seedRng(seed) };
  const random = () => nextRandom(holder);
  const brains = Object.fromEntries(first.players.map(({ id }, i) => [id, { style: BOT_STYLES[i % BOT_STYLES.length]!, skill: 0.8 }]));
  const memories = new Map(first.players.map(({ id }) => [id, newBotMemory()]));
  let state = first;
  for (let made = 0; state.status === "playing" && made < most; made++) {
    const next = nextBotMove(state, brains, memories, random);
    if (!next && state.turn.stage.type !== "auction") throw new Error("Nobody can move");
    const { state: after, events } = next ? make(next.playerId, next.action) : make(SERVER_ID, { type: "closeAuction" });
    for (const [id, memory] of memories) rememberEvents(memory, id, events, made + 1);
    state = after;
  }
  return state;
}

/** A game played to its end, or `most` moves of one. */
export function botGame(seed: string, people: number, bots: number, { settings = {}, most }: { settings?: GameStart["settings"]; most?: number } = {}) {
  const start: GameStart = { seats: seatsOf(people, bots), settings, seed };
  const moves: Move[] = [];
  const steps: Array<{ before: GameState; events: GameEvent[]; after: GameState }> = [];
  const holder = { rng: seedRng(`${seed} moves`) };
  let state = startOnlineGame(start);
  const end = playByBots(state, seed, (playerId, action) => {
    const move: Move = { seq: moves.length + 1, playerId, action, random: Math.floor(nextRandom(holder) * 2 ** 32) };
    const result = applyMove(state, move);
    if (!result.ok) throw new Error(result.reason);
    moves.push(move);
    steps.push({ before: state, events: result.events, after: result.state });
    state = result.state;
    return result;
  }, most);
  return { start, moves, steps, end };
}
