import { describe, expect, it } from "vitest";
import type { RoomListing } from "@game/shared";
import { NICKNAME_KEY, describeListing, hasRoomForPerson, loadNickname, pickRoomToJoin, saveNickname } from "./rooms.js";

const room = (code: string, players: number, maxPlayers: number, started = false): RoomListing => ({ code, host: "Ann", players, bots: 0, maxPlayers, started, themeId: "city" });

describe("pickRoomToJoin", () => {
  it("takes the first room that is taking players", () => {
    expect(pickRoomToJoin([room("AAAA", 2, 4), room("BBBB", 1, 4)])?.code).toBe("AAAA");
  });

  it("skips full rooms and started ones", () => {
    expect(pickRoomToJoin([room("AAAA", 4, 4), room("BBBB", 2, 4, true), room("CCCC", 3, 4)])?.code).toBe("CCCC");
  });

  it("is null when no room can be joined", () => {
    expect(pickRoomToJoin([])).toBeNull();
    expect(pickRoomToJoin([room("AAAA", 4, 4), room("BBBB", 2, 4, true)])).toBeNull();
  });
});

describe("rooms with bots", () => {
  const withBots = (code: string, players: number, bots: number, maxPlayers = 4, started = false): RoomListing => ({ code, host: "Ann", players, bots, maxPlayers, started, themeId: "city" });

  it("a room full of people and bots still has room for a person: a bot gives up its seat", () => {
    expect(hasRoomForPerson(withBots("AAAA", 4, 3))).toBe(true);
    expect(hasRoomForPerson(withBots("AAAA", 4, 0))).toBe(false);
    expect(hasRoomForPerson(withBots("AAAA", 4, 3, 4, true))).toBe(false);
    expect(pickRoomToJoin([withBots("AAAA", 4, 0), withBots("BBBB", 4, 2)])?.code).toBe("BBBB");
  });

  it("names people and bots apart", () => {
    expect(describeListing(withBots("AAAA", 5, 3, 6))).toBe("2 players + 3 bots");
    expect(describeListing(withBots("AAAA", 2, 1))).toBe("1 player + 1 bot");
    expect(describeListing(withBots("AAAA", 5, 3, 6, true))).toBe("in progress, 2 players + 3 bots");
  });
});

describe("describeListing", () => {
  it("counts the seats of a waiting room and the players of a started one", () => {
    expect(describeListing(room("AAAA", 2, 4))).toBe("2 of 4 players");
    expect(describeListing(room("AAAA", 3, 4, true))).toBe("in progress, 3 playing");
  });
});

describe("the remembered nickname", () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
  };

  it("comes back after it was saved, and is empty before", () => {
    const store = memory();
    expect(loadNickname(store)).toBe("");
    saveNickname(store, "Ann");
    expect(store.kept.get(NICKNAME_KEY)).toBe("Ann");
    expect(loadNickname(store)).toBe("Ann");
  });

  it("copes with no storage, or storage that refuses", () => {
    expect(loadNickname(null)).toBe("");
    expect(() => saveNickname(null, "Ann")).not.toThrow();
    const broken = {
      getItem: () => {
        throw new Error("off");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadNickname(broken)).toBe("");
    expect(() => saveNickname(broken, "Ann")).not.toThrow();
  });
});
