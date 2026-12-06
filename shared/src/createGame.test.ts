import { describe, expect, it } from "vitest";
import {
  BOARD,
  DEFAULT_SETTINGS,
  GameSetupError,
  activePlayers,
  createGame,
  getCurrentPlayer,
  getPlayer,
  getProperty,
  isOwnable,
  ownedTiles,
  type NewPlayer,
} from "./index.js";
import { makePlayers } from "./testUtils.js";

describe("createGame", () => {
  it.each([2, 3, 4, 5, 6])("starts a %i-player game with everyone on Start", (count) => {
    const game = createGame({ players: makePlayers(count) });

    expect(game.status).toBe("playing");
    expect(game.players).toHaveLength(count);
    for (const player of game.players) {
      expect(player).toMatchObject({
        cash: DEFAULT_SETTINGS.startingCash,
        position: 0,
        inJail: false,
        jailTurns: 0,
        jailCards: [],
        bankrupt: false,
      });
    }
  });

  it("keeps the given turn order and starts with the first player rolling", () => {
    const game = createGame({ players: makePlayers(3) });

    expect(game.players.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    expect(game.currentPlayerIndex).toBe(0);
    expect(game.turn).toEqual({
      number: 1,
      doublesCount: 0,
      lastRoll: null,
      rollAgain: false,
      stage: { type: "awaitingRoll" },
    });
    expect(game.holidayPot).toBe(0);
    expect(game.winnerId).toBeNull();
  });

  it("shuffles both card decks from the seed", () => {
    const game = createGame({ players: makePlayers(2), seed: "decks" });
    const again = createGame({ players: makePlayers(2), seed: "decks" });
    const other = createGame({ players: makePlayers(2), seed: "other decks" });
    const ids = Array.from({ length: 16 }, (_, i) => i);

    for (const deck of ["chance", "chest"] as const) {
      expect([...game.decks[deck]].sort((a, b) => a - b)).toEqual(ids);
      expect(game.decks[deck]).not.toEqual(ids); // shuffled, not in list order
      expect(game.decks[deck]).toEqual(again.decks[deck]);
    }
    expect(other.decks).not.toEqual(game.decks);
  });

  it("applies setting changes on top of the defaults", () => {
    const game = createGame({ players: makePlayers(2), settings: { startingCash: 2000, auctions: false } });

    expect(game.settings).toEqual({ ...DEFAULT_SETTINGS, startingCash: 2000, auctions: false });
    expect(game.players.every((p) => p.cash === 2000)).toBe(true);
  });

  it("tracks all 28 ownable tiles, all unowned with no buildings", () => {
    const game = createGame({ players: makePlayers(2) });
    const ownable = BOARD.filter(isOwnable);

    expect(ownable).toHaveLength(28);
    expect(Object.keys(game.properties)).toHaveLength(28);
    for (const tile of ownable) {
      expect(game.properties[tile.index]).toEqual({ owner: null, buildings: 0, mortgaged: false });
    }
  });

  it("has no property entry for tiles that can't be owned", () => {
    const game = createGame({ players: makePlayers(2) });

    for (const tile of BOARD.filter((t) => !isOwnable(t))) {
      expect(game.properties[tile.index]).toBeUndefined();
    }
  });

  it("trims names and leaves the input untouched", () => {
    const input: NewPlayer[] = [
      { id: "a", name: "  Ana  ", color: "#ef4444" },
      { id: "b", name: "Ben", color: "#3b82f6" },
    ];
    const copy = JSON.parse(JSON.stringify(input)) as NewPlayer[];
    const game = createGame({ players: input });

    expect(game.players[0]?.name).toBe("Ana");
    expect(input).toEqual(copy);
  });

  it("creates games that share no data", () => {
    const a = createGame({ players: makePlayers(2), seed: "same" });
    const b = createGame({ players: makePlayers(2), seed: "same" });

    expect(a).toEqual(b);
    expect(a.players[0]).not.toBe(b.players[0]);
    expect(a.properties[1]).not.toBe(b.properties[1]);
    expect(a.settings).not.toBe(b.settings);
    expect(a.rng).not.toBe(b.rng);
  });

  it("produces plain data that survives a JSON round trip", () => {
    const game = createGame({ players: makePlayers(4) });
    expect(JSON.parse(JSON.stringify(game))).toEqual(game);
  });
});

describe("createGame rejects bad setups", () => {
  const rejects = (options: Parameters<typeof createGame>[0], message: RegExp) =>
    expect(() => createGame(options)).toThrow(message);

  it("throws GameSetupError", () => {
    expect(() => createGame({ players: makePlayers(1) })).toThrow(GameSetupError);
  });

  it("rejects too few or too many players", () => {
    rejects({ players: makePlayers(1) }, /at least 2 players/);
    rejects({ players: makePlayers(7) }, /at most 6 players/);
    rejects({ players: makePlayers(4), settings: { maxPlayers: 3 } }, /at most 3 players/);
  });

  it("rejects bad settings", () => {
    rejects({ players: makePlayers(2), settings: { maxPlayers: 1 } }, /Max players/);
    rejects({ players: makePlayers(2), settings: { maxPlayers: 7 } }, /Max players/);
    rejects({ players: makePlayers(2), settings: { startingCash: 0 } }, /Starting cash/);
    rejects({ players: makePlayers(2), settings: { startingCash: 10.5 } }, /Starting cash/);
  });

  it("rejects duplicate ids, names and colours", () => {
    const [a, b] = makePlayers(2) as [NewPlayer, NewPlayer];
    rejects({ players: [a, { ...b, id: a.id }] }, /id "p1"/);
    rejects({ players: [a, { ...b, name: a.name.toUpperCase() }] }, /called/);
    rejects({ players: [a, { ...b, color: a.color.toUpperCase() }] }, /colour/);
  });

  it("rejects missing ids and blank or long names", () => {
    const [a, b] = makePlayers(2) as [NewPlayer, NewPlayer];
    rejects({ players: [a, { ...b, id: "" }] }, /needs an id/);
    rejects({ players: [a, { ...b, name: "   " }] }, /needs a name/);
    rejects({ players: [a, { ...b, name: "x".repeat(21) }] }, /at most 20 characters/);
  });

  it("rejects the reserved ids used for the bank and the Holiday pot", () => {
    const [a, b] = makePlayers(2) as [NewPlayer, NewPlayer];
    rejects({ players: [a, { ...b, id: "bank" }] }, /"bank" can't be used/);
    rejects({ players: [a, { ...b, id: "pot" }] }, /"pot" can't be used/);
  });
});

describe("selectors", () => {
  it("find the current player and players by id", () => {
    const game = createGame({ players: makePlayers(3) });

    expect(getCurrentPlayer(game).id).toBe("p1");
    expect(getCurrentPlayer({ ...game, currentPlayerIndex: 2 }).id).toBe("p3");
    expect(getPlayer(game, "p2")?.name).toBe("Player 2");
    expect(getPlayer(game, "nobody")).toBeUndefined();
  });

  it("look up property state and ownership", () => {
    const game = createGame({ players: makePlayers(2) });
    game.properties[39] = { owner: "p2", buildings: 0, mortgaged: false };
    game.properties[1] = { owner: "p2", buildings: 0, mortgaged: false };

    expect(getProperty(game, 1)?.owner).toBe("p2");
    expect(getProperty(game, 0)).toBeUndefined(); // Start can't be owned
    expect(ownedTiles(game, "p2")).toEqual([1, 39]);
    expect(ownedTiles(game, "p1")).toEqual([]);
  });

  it("list only players still in the game", () => {
    const game = createGame({ players: makePlayers(3) });
    game.players[1]!.bankrupt = true;

    expect(activePlayers(game).map((p) => p.id)).toEqual(["p1", "p3"]);
  });
});
