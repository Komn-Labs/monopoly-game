import { describe, expect, it } from "vitest";
import type { RoomListing } from "@game/shared";
import { NICKNAME_KEY, describeListing, loadNickname, pickRoomToJoin, saveNickname } from "./rooms.js";

const room = (code: string, players: number, maxPlayers: number, started = false): RoomListing => ({ code, host: "Ann", players, bots: 0, maxPlayers, started });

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
