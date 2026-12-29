/** What bots say: the limits, the replies, and that every line fits a chat message. */
import { describe, expect, it } from "vitest";
import type { GameEvent } from "../actions.js";
import { BOARD, tileNamed } from "../board.js";
import { MAX_CHAT_LENGTH, MAX_NAME_LENGTH } from "../config.js";
import { createGame } from "../createGame.js";
import { nextRandom, seedRng } from "../rng.js";
import {
  BIG_RENT,
  BOT_GAP_MS,
  BotChatter,
  LINES,
  MAX_TYPING_MS,
  MIN_TYPING_MS,
  ROOM_GAP_MS,
  chattiness,
  fill,
  longestLine,
  momentsOf,
  topicsOf,
  typingMs,
  type ChatBot,
} from "./chat.js";
import { MADE_UP, withWords } from "../testing/madeUpTheme.js";

const rand = (seed: string) => {
  const holder = { rng: seedRng(seed) };
  return () => nextRandom(holder);
};
const game = () =>
  createGame({
    players: [
      { id: "a", name: "Ann", color: "#111111" },
      { id: "n", name: "Nimal", color: "#222222", bot: true },
      { id: "m", name: "Mei", color: "#333333", bot: true },
    ],
    seed: "chat",
  });
/** Seats whose chattiness is known: found by searching the ids. */
const seatsWith = (wanted: (c: number) => boolean, count: number): string[] => {
  const found: string[] = [];
  for (let i = 0; found.length < count; i++) if (wanted(chattiness(`seat-${i}`))) found.push(`seat-${i}`);
  return found;
};
const [chatty, otherChatty] = seatsWith((c) => c === 1, 2) as [string, string];
const [quiet] = seatsWith((c) => c === 0, 1) as [string];
const bots = (...ids: string[]): ChatBot[] => ids.map((id) => ({ id, name: `Bot ${id}` }));
const always = () => 0; // every roll succeeds

describe("the lines", () => {
  it("every line, with the longest name, tile and amount, fits a chat message", () => {
    expect(longestLine()).toBeLessThanOrEqual(MAX_CHAT_LENGTH);
    expect(MAX_NAME_LENGTH).toBe(20); // the longest name the line check uses
  });

  it("no line is empty or has a slot left unfilled", () => {
    for (const lines of Object.values(LINES)) {
      for (const line of lines) {
        expect(line.trim()).not.toBe("");
        expect(fill(line, { name: "Ann", tile: "Mudbrook", amount: "$250" })).not.toMatch(/[{}]/);
      }
    }
  });

  it("some lines are lower case, and there is more than one way to say most things", () => {
    expect(Object.values(LINES).flat().some((line) => line === line.toLowerCase())).toBe(true);
    expect(Object.entries(LINES).filter(([, lines]) => lines.length === 1).map(([topic]) => topic)).toEqual(["areYouBot"]);
  });

  it("fills in the amount as the game writes it", () => {
    expect(fill("ouch, {amount} to {name}", { name: "Ann", amount: "$1,250" })).toBe("ouch, $1,250 to Ann");
  });
});

describe("typing time", () => {
  it("is 1.5 to 5 s, longer for a longer line", () => {
    for (const line of Object.values(LINES).flat()) {
      for (const r of [0, 0.5, 0.999]) {
        const ms = typingMs(fill(line, { name: "W".repeat(20), tile: "Silver Birch Boulevard", amount: "$12,345" }), () => r);
        expect(ms).toBeGreaterThanOrEqual(MIN_TYPING_MS);
        expect(ms).toBeLessThanOrEqual(MAX_TYPING_MS);
      }
    }
    expect(typingMs("hi", () => 0)).toBeLessThan(typingMs("a much longer line than that, really", () => 0));
  });
});

describe("chattiness", () => {
  it("is the same for the same seat, and some bots never write while others always do", () => {
    expect(chattiness("seat-3")).toBe(chattiness("seat-3"));
    const levels = new Set(Array.from({ length: 200 }, (_, i) => chattiness(`seat-${i}`)));
    expect(levels.has(0)).toBe(true);
    expect(levels.has(1)).toBe(true);
    expect([...levels].every((c) => c >= 0 && c <= 1)).toBe(true);
  });

  it("a bot that never writes says nothing on its own", () => {
    const chatter = new BotChatter(always);
    for (let t = 0; t < 50; t++) expect(chatter.start(bots(quiet), t * 100_000)).toBeNull();
  });
});

describe("the limits", () => {
  it("one bot line per room in 20 s, counted from when the line appears", () => {
    const chatter = new BotChatter(always);
    const room = bots(chatty, otherChatty);
    const first = chatter.start(room, 0)!;
    expect(first).not.toBeNull();
    // Right away, and until the room's gap after the line appeared: nothing from any bot.
    expect(chatter.start(room, 1000)).toBeNull();
    expect(chatter.start(room, first.typingMs + ROOM_GAP_MS - 1)).toBeNull();
  });

  it("a line heard in the chat counts, whoever sent it: a bot that takes over keeps the limits", () => {
    const chatter = new BotChatter(always);
    const room = bots(chatty, otherChatty);
    chatter.heard(chatty, 1000);
    expect(chatter.start(room, 1000 + ROOM_GAP_MS - 1)).toBeNull(); // the room's gap, for everyone
    const next = chatter.start(room, 1000 + ROOM_GAP_MS)!;
    expect(next.botId).toBe(otherChatty); // the one that spoke waits for its own minute
    expect(new BotChatter(always).start([room[0]!], 1000 + ROOM_GAP_MS)).not.toBeNull(); // a chatter that heard nothing would have spoken
  });

  it("one line per bot per 60 s, even after the room's gap is over", () => {
    const chatter = new BotChatter(always);
    const alone = bots(chatty);
    const first = chatter.start(alone, 0)!;
    const afterRoomGap = first.typingMs + ROOM_GAP_MS + 1;
    expect(afterRoomGap).toBeLessThan(first.typingMs + BOT_GAP_MS);
    expect(chatter.start(alone, afterRoomGap)).toBeNull();
    expect(chatter.start(alone, first.typingMs + BOT_GAP_MS + 1)).not.toBeNull();
  });

  it("never floods: over an hour of constant events, at most one line per 20 s, and one per bot per minute", () => {
    const state = game();
    const chatter = new BotChatter(rand("flood"));
    const room = bots(chatty, otherChatty);
    const lines: { at: number; botId: string }[] = [];
    const events: GameEvent[] = [{ type: "wentToJail", playerId: "a", reason: "goToJailTile" }];
    for (let t = 0; t < 3_600_000; t += 500) {
      const said = chatter.reactTo(events, state, room, t) ?? chatter.reply({ from: "a", text: "gg lol hi" }, room, t);
      if (said) lines.push({ at: t + said.typingMs, botId: said.botId });
    }
    expect(lines.length).toBeGreaterThan(10);
    for (let i = 1; i < lines.length; i++) expect(lines[i]!.at - lines[i - 1]!.at).toBeGreaterThanOrEqual(ROOM_GAP_MS - 1);
    for (const bot of room) {
      const own = lines.filter((l) => l.botId === bot.id);
      for (let i = 1; i < own.length; i++) expect(own[i]!.at - own[i - 1]!.at).toBeGreaterThanOrEqual(BOT_GAP_MS - 1);
    }
  });
});

describe("what happens in the game", () => {
  const state = game();
  const room: ChatBot[] = [{ id: "n", name: "Nimal" }, { id: "m", name: "Mei" }];
  const rent = (from: string, to: string, amount: number): GameEvent => ({ type: "payment", from, to, amount, reason: "rent" });

  it("big rent paid or received by a bot is a moment, small rent is not", () => {
    expect(momentsOf([rent("n", "a", BIG_RENT)], state, room)).toEqual([{ topic: "rentPaid", slots: { name: "Ann", amount: `$${BIG_RENT}` }, only: ["n"] }]);
    expect(momentsOf([rent("a", "m", 500)], state, room)).toEqual([{ topic: "rentReceived", slots: { name: "Ann", amount: "$500" }, only: ["m"] }]);
    expect(momentsOf([rent("a", "n", BIG_RENT - 1)], state, room)).toEqual([]);
    expect(momentsOf([{ type: "payment", from: "a", to: "bank", amount: 900, reason: "tax" }], state, room)).toEqual([]);
  });

  it("a set a player has just completed, jail, a bankruptcy and the end", () => {
    const brown = createGame({ players: [{ id: "a", name: "Ann", color: "#1" }, { id: "n", name: "Nimal", color: "#2", bot: true }], seed: "set" });
    for (const name of ["Mudbrook", "Clayton Row"]) brown.properties[tileNamed(name)] = { owner: "n", buildings: 0, mortgaged: false };
    const bought: GameEvent = { type: "bought", playerId: "n", tileIndex: tileNamed("Clayton Row"), price: 70 };
    expect(momentsOf([bought], brown, [{ id: "n", name: "Nimal" }])).toEqual([{ topic: "setSelf", slots: { tile: "Clayton Row" }, only: ["n"] }]);
    expect(momentsOf([{ ...bought, playerId: "a" }], brown, [{ id: "n", name: "Nimal" }]).map((m) => m.topic)).toEqual([]); // not Ann's set
    expect(momentsOf([{ type: "wentToJail", playerId: "a", reason: "card" }], state, room)[0]).toMatchObject({ topic: "jailOther", slots: { name: "Ann" } });
    expect(momentsOf([{ type: "wentToJail", playerId: "n", reason: "card" }], state, room)[0]).toMatchObject({ topic: "jailSelf", only: ["n"] });
    expect(momentsOf([{ type: "wentBankrupt", playerId: "a", creditorId: null, tiles: [] }], state, room)[0]).toMatchObject({ topic: "bankruptOther" });
    expect(momentsOf([{ type: "gameOver", winnerId: "m" }], state, room)[0]).toMatchObject({ topic: "win", only: ["m"] });
    expect(momentsOf([{ type: "gameOver", winnerId: "a" }], state, room)[0]).toMatchObject({ topic: "winOther", slots: { name: "Ann" } });
    expect(BOARD.length).toBeGreaterThan(0);
  });

  it("a bot writes money with the sign of the game's theme", () => {
    withWords(MADE_UP, () => {
      for (const event of [rent("n", "a", 1250), rent("a", "m", 1250)]) {
        expect(momentsOf([event], state, room).map(({ slots }) => slots.amount)).toEqual(["£1,250"]);
      }
    });
  });

  it("only the bot involved speaks about its own rent, and the line names the other player", () => {
    const chatter = new BotChatter(always);
    const named: ChatBot[] = [{ id: chatty, name: "Nimal" }, { id: "other-bot", name: "Mei" }];
    const said = chatter.reactTo([rent("a", chatty, 400)], state, named, 0)!;
    expect(said.botId).toBe(chatty);
    // One of the book's lines, with the payer's name in the game (Ann) and the amount.
    expect(LINES.rentReceived.map((line) => fill(line, { name: "Ann", amount: "$400" }))).toContain(said.text);
  });
});

describe("answering people", () => {
  const room: ChatBot[] = [{ id: chatty, name: "Nimal" }, { id: otherChatty, name: "Aiko" }];
  const said = (text: string, bots = room, random = always) => new BotChatter(random).reply({ from: "a", text }, bots, 0);

  it("what each kind of message is about", () => {
    expect(topicsOf("hi everyone")).toEqual(["hi"]);
    expect(topicsOf("gl all, have fun")).toEqual(["goodLuck"]);
    expect(topicsOf("gg")).toEqual(["goodGame"]);
    expect(topicsOf("lol that was close")).toEqual(["laugh"]);
    expect(topicsOf("are you a bot?")).toEqual(["areYouBot"]);
    expect(topicsOf("is Nimal a robot?")).toEqual(["areYouBot"]);
    expect(topicsOf("Are u a human")).toEqual(["areYouBot"]);
    expect(topicsOf("buy the station")).toEqual([]);
    expect(topicsOf("this is a nice game")).toEqual([]);
  });

  it("asked whether it is a bot, a bot says yes, with the same words every time", () => {
    for (const text of ["are you a bot?", "Are you a robot", "is this an AI?", "r u a bot"]) {
      expect(said(text)?.text).toBe("yep, I'm a bot 🤖");
    }
    // Even a bot that never writes unprompted answers that question.
    expect(said("are you a bot?", [{ id: quiet, name: "Quiet" }])?.text).toBe("yep, I'm a bot 🤖");
  });

  it("the bot called by name answers, and a name inside another word doesn't count", () => {
    const named = said("hey Aiko, are you a bot?");
    expect(named).toMatchObject({ botId: otherChatty, text: "yep, I'm a bot 🤖" });
    expect(said("Aiko?")?.botId).toBe(otherChatty);
    expect(said("Aikorea is nice")).toBeNull();
    expect(said("NIMAL!")?.botId).toBe(chatty);
  });

  it("hi, gl, gg and lol get a short line from the book, never the person's own words", () => {
    const book = (topic: keyof typeof LINES) => [...LINES[topic]] as string[];
    expect(book("hi")).toContain(said("hi")!.text);
    expect(book("goodLuck")).toContain(said("gl")!.text);
    expect(book("goodGame")).toContain(said("gg")!.text);
    expect(book("laugh")).toContain(said("lol")!.text);
    const rude = said("hello, my password is hunter2")!;
    expect(rude.text).not.toContain("hunter2");
    expect(Object.values(LINES).flat()).toContain(rude.text);
  });

  it("an honest answer waits for the room's gap instead of talking over another bot, or being dropped", () => {
    const chatter = new BotChatter(always);
    const first = chatter.start(room, 0)!;
    const answer = chatter.reply({ from: "a", text: "are you a bot?" }, room.filter((b) => b.id !== first.botId), 1000)!;
    expect(answer.text).toBe("yep, I'm a bot 🤖");
    // It appears only after the first line's gap (counted from when that line appeared).
    expect(1000 + answer.typingMs).toBeGreaterThanOrEqual(first.typingMs + ROOM_GAP_MS);
  });

  it("nothing for an ordinary message, a bot's own line, or when the limits say wait", () => {
    expect(said("I'll buy the station")).toBeNull();
    expect(new BotChatter(always).reply({ from: chatty, text: "hi" }, room, 0)).toBeNull();
    const chatter = new BotChatter(always);
    expect(chatter.reply({ from: "a", text: "hi" }, room, 0)).not.toBeNull();
    expect(chatter.reply({ from: "a", text: "hi" }, room, 1000)).toBeNull();
  });
});
