import { describe, expect, it } from "vitest";
import type { ChatMessage, Seat } from "@game/shared";
import { BLOCKED_KEY, MOST_BLOCKED, loadBlocked, saveBlocked, strangers, withBlocked, withoutBlocked } from "./blocked.js";

const store = (value?: string) => {
  const items = new Map(value === undefined ? [] : [[BLOCKED_KEY, value]]);
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, to: string) => void items.set(key, to), removeItem: (key: string) => void items.delete(key) };
};
const said = (from: string, id: number): ChatMessage => ({ id, from, name: from.toUpperCase(), text: "hi", at: id });
const seat = (id: string, bot?: true): Seat => ({ id, name: id.toUpperCase(), color: "#f00", bot });

describe("blocked players", () => {
  it("are kept for a reload, the latest of them", () => {
    const kept = store();
    let blocked = loadBlocked(kept);
    for (let i = 0; i <= MOST_BLOCKED; i++) blocked = withBlocked(blocked, `p${i}`, true);
    saveBlocked(kept, blocked);
    expect(loadBlocked(kept).size).toBe(MOST_BLOCKED);
    expect(loadBlocked(kept).has("p0")).toBe(false);
    saveBlocked(kept, withBlocked(blocked, "p7", false));
    expect(loadBlocked(kept).has("p7")).toBe(false);
  });

  it("are nobody when what was kept can't be read, or nothing can be kept", () => {
    for (const bad of ["{", "5", '{"a":1}', "null"]) expect(loadBlocked(store(bad)).size).toBe(0);
    expect([...loadBlocked(store('["a",5,null]'))]).toEqual(["a"]);
    expect(loadBlocked(null).size).toBe(0);
    const full = { ...store(), setItem: () => { throw new Error("full"); } };
    expect(() => saveBlocked(full, new Set(["a"]))).not.toThrow();
  });

  it("have no messages in the chat, written or spoken, and one's own always show", () => {
    const messages = [said("a", 1), said("b", 2), { ...said("b", 3), voice: { mime: "audio/webm", ms: 1, audio: null } }, said("c", 4)];
    expect(withoutBlocked(messages, new Set(["b", "a"]), "a").map((m) => m.id)).toEqual([1, 4]);
    expect(withoutBlocked(messages, new Set(), "a")).toBe(messages);
  });

  it("are chosen from the other people here and those who wrote and left, never bots or oneself", () => {
    const found = strangers([seat("a"), seat("b"), seat("rob", true)], [said("a", 1), said("rob", 2), said("gone", 3)], "a");
    expect(found.map(({ name }) => name).sort()).toEqual(["B", "GONE"]);
    expect(strangers([seat("a")], [], null)).toHaveLength(1); // someone watching
  });
});
