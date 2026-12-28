/**
 * A whole online game against bots, from a room to a winner, over real
 * sockets: two people (the game checker's "play to win" players) and two bots
 * in one room. The host's browser is the bot runner: it asks the brain what a
 * bot would do (`nextBotMove`) and sends it as the bot (`game:move` with `as`),
 * the same way the page does, but without the pauses. Both browsers must end
 * with the same finished game, and no bot move may be refused by the rules.
 */
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  applyMove,
  newBotMemory,
  nextBotMove,
  nextRandom,
  rememberEvents,
  seedRng,
  startOnlineGame,
  isOfferActionType,
  type BotMemory,
  type GameAction,
  type GameState,
  type Move,
} from "@game/shared";
import { randomAction } from "../../shared/src/testing/gameCheck.js";
import type { Connection as ClientSocket } from "../../client/src/connection.js";
import { handleConnections } from "./connections.js";
import { Hub } from "./hub.js";
import { RoomStore } from "./rooms.js";
import { Stats } from "./stats/stats.js";
import { TestServer, connect } from "./testing/lines.js";
import { SILENT_DATABASE } from "./testing/statsDatabase.js";

/** One browser: its socket, and the game it applies the server's moves to. */
interface Browser {
  socket: ClientSocket;
  seatId: string;
  state?: GameState;
  seq: number;
  /** Moves the server sent that the rules refused here: there are none, as it refuses them first. */
  refusedMoves: number[];
}

const sockets: ClientSocket[] = [];
let server: TestServer | undefined;
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  server?.stop();
});

describe("a whole online game with bots", () => {
  it("two people and two bots play from a room to a winner, and both browsers end with the same game", async () => {
    const hub = new Hub();
    const store = new RoomStore();
    // The game must not notice that the stats database never answers.
    const stats = new Stats(SILENT_DATABASE);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => void vi.restoreAllMocks());
    // Auctions close at once, nobody is slow, and the room doesn't fill itself.
    handleConnections(hub, store, { rateLimits: false, botFill: false, clockTimes: { auctionMs: 15 }, stats });
    server = new TestServer(hub);
    const { address } = server;

    const botMoves: Move[] = [];
    const open = async (): Promise<Browser> => {
      const socket: ClientSocket = connect(address);
      sockets.push(socket);
      const browser: Browser = { socket, seatId: "", seq: 0, refusedMoves: [] };
      socket.on("game:started", (start) => {
        browser.state = startOnlineGame(start);
      });
      socket.on("game:move", (move) => {
        const result = applyMove(browser.state!, move);
        if (result.ok) browser.state = result.state;
        else browser.refusedMoves.push(move.seq);
        browser.seq = move.seq;
        if (browser === ana) {
          if (bots.has(move.playerId)) botMoves.push(move);
          if (result.ok) for (const [id, memory] of memories) rememberEvents(memory, id, result.events, move.seq);
        }
      });
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      return browser;
    };
    const bots = new Set<string>();
    const memories = new Map<string, BotMemory>();
    const ana = await open();
    const ben = await open();
    const created = await ana.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    ana.seatId = created.seatId;
    const joined = await ben.socket.emitWithAck("room:join", { code: created.room.code, name: "Ben" });
    if (!joined.ok) throw new Error(joined.error.message);
    ben.seatId = joined.seatId;
    for (let i = 0; i < 2; i++) expect(await ana.socket.emitWithAck("room:addBot")).toEqual({ ok: true });
    const room = store.get(created.room.code)!;
    for (const seat of room.seats) if (seat.bot) {
      bots.add(seat.id);
      memories.set(seat.id, newBotMemory());
    }
    const personalities = Object.fromEntries([...bots].map((id, i) => [id, { style: (["trader", "bold"] as const)[i]!, skill: 0.8 }]));
    expect(await ana.socket.emitWithAck("game:start")).toEqual({ ok: true });
    await until(() => ana.state !== undefined && ben.state !== undefined, "the game to start");

    const holder = { rng: seedRng("whole online game") };
    const random = () => nextRandom(holder);
    const people = [ana, ben];
    const sent = async (from: Browser, action: GameAction, as?: string) => {
      const reply = await from.socket.emitWithAck("game:move", { action, as });
      // Auctions close after 15 ms here: a bid that comes just after that is late, not wrong.
      if (!reply.ok && reply.error.code === "against-rules" && action.type === "bid") return until(() => ana.state!.turn.stage.type !== "auction", "the auction's end to reach Ana");
      // The people here offer and counter at random, sometimes what nobody has: the game checker skips those too. A bot never may.
      if (!reply.ok && reply.error.code === "against-rules" && (action.type === "offerTrade" || action.type === "counterTrade") && !as) return;
      // An answer to an offer that the auction's end made impossible is late too.
      if (!reply.ok && reply.error.code === "against-rules" && "offerId" in action) return until(() => !ana.state!.offers.some((offer) => offer.id === action.offerId), "the offer's end to reach Ana");
      if (!reply.ok) throw new Error(`${JSON.stringify(action)} was refused by the server: ${reply.error.message}`);
      await until(() => ana.seq >= reply.seq && ben.seq >= reply.seq, `move ${reply.seq} to reach both`);
    };

    // The table: an offer to a bot first, then bots in an auction or on their turn, else whoever's turn it is.
    let actions = 0;
    while (ana.state!.status === "playing") {
      if (++actions > 40_000) throw new Error(`No winner after ${actions} actions (turn ${ana.state!.turn.number})`);
      const state = ana.state!;
      const botMove = nextBotMove(state, personalities, memories, random);
      if (botMove) {
        await sent(ana, botMove.action, botMove.playerId); // the runner speaks for the bot
        continue;
      }
      const current = state.players[state.currentPlayerIndex]!;
      const actors = state.turn.stage.type === "auction" ? people : people.filter((p) => p.seatId === current.id);
      const answer = state.offers.find((o) => people.some((p) => p.seatId === o.to));
      let acted = false;
      for (const person of answer ? people.filter((p) => p.seatId === answer.to) : actors) {
        const action = randomAction(state, person.seatId, random, (type) => (answer ? isOfferActionType(type) : !isOfferActionType(type) && type !== "closeAuction" && type !== "voteKick"), true);
        if (!action) continue;
        // An offer the rules refuse is skipped here, as the game checker does.
        await sent(person, action);
        acted = true;
        break;
      }
      // Nobody has a move (an auction nobody bids in): the server's countdown closes it.
      if (!acted) await new Promise((resolve) => setTimeout(resolve, 5));
    }

    expect(ana.state!.status).toBe("finished");
    expect(ana.state!.winnerId).not.toBeNull();
    expect(JSON.stringify(ben.state)).toBe(JSON.stringify(ana.state));
    expect(botMoves.length).toBeGreaterThan(20); // the bots really played, through the runner
    expect(ana.refusedMoves).toEqual([]);
    await expect(Promise.race([stats.flush(), new Promise((resolve) => setTimeout(resolve, 20, "still waiting"))])).resolves.toBe("still waiting");
    expect(ben.refusedMoves).toEqual([]);
  }, 120_000);
});

async function until(ready: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
