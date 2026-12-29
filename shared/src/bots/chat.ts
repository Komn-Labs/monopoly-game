/**
 * What bots say in an online room's chat (docs/BOTS.md, section 9): short
 * written English lines, now and then, free (no AI). Every line a bot can say
 * is in this file: a bot never repeats or quotes what a person wrote, and
 * never sends a voice message.
 *
 * Limits, so bots never flood the chat: at most one line per bot per 60 s and
 * one bot line per room per 20 s (counted from when the line appears); each bot
 * has a chattiness, and some never write unprompted. A bot asked whether it is
 * a bot always says yes: if another bot has just spoken, it waits for the room's
 * gap rather than keep quiet or talk over it.
 *
 * The room's bot runner owns one `BotChatter`, feeds it what happens and what
 * people write, and sends each line it returns after its typing time, as the
 * bot (`chat:send` with `as`). Every browser tells its chatter of the bot lines
 * it sees (`heard`), so the limits hold when another browser takes over.
 */
import type { GameEvent } from "../actions.js";
import { BOARD, groupTiles } from "../board.js";
import { nextRandom, seedRng } from "../rng.js";
import type { ThemeWords } from "../themes/words.js";
import type { GameState, PlayerId } from "../types.js";
import { WORDS, formatMoney, moneyIn, tileName, wordsOf } from "../words.js";

/** A bot of the room, as the chatter needs to know it. */
export interface ChatBot {
  id: PlayerId;
  name: string;
}

/** A line to send: who says it, what, and how long it "types" first. */
export interface Utterance {
  botId: PlayerId;
  text: string;
  typingMs: number;
}

/** One bot line per room in this time, and one per bot (ms). */
export const ROOM_GAP_MS = 20_000;
export const BOT_GAP_MS = 60_000;
/** How long a bot "types" before a line appears. */
export const MIN_TYPING_MS = 1_500;
export const MAX_TYPING_MS = 5_000;
/** Rent at least this big is worth a word. */
export const BIG_RENT = 200;

/** What a bot can talk about. Slots: {name} a player, {tile} a tile, {amount} money, {jail} and {the jail} the theme's words for it. */
export const LINES = {
  start: ["good luck everyone!", "let's go 🎲", "hi all, have fun", "may the dice be kind", "gl hf", "ready when you are"],
  rentPaid: ["ouch, {amount} to {name}", "{name} is on a roll… {amount} gone", "well, that hurt: {amount}", "ok {name}, you got me for {amount}", "{amount}! my wallet is crying"],
  rentReceived: ["thanks for the {amount}, {name}", "nice, {amount} from {name}", "that's {amount} for me 😄", "cha-ching", "{amount}, I'll take it"],
  setSelf: ["{tile} completes my set!", "a full set at last 😎", "now we're talking, time to build", "set complete, watch out"],
  setOther: ["{name} has a full set now, careful", "uh oh, {name} completed a set", "{name} is getting dangerous"],
  jailSelf: ["{jail} again…", "off to {jail} I go", "not {the jail} 😩", "see you in a few turns"],
  jailOther: ["{name} is off to {jail}", "{jail} for {name}!", "enjoy {the jail}, {name}"],
  auctionStart: ["auction for {tile}!", "{tile} is up, who wants it?", "ooh, {tile}"],
  auctionWon: ["{tile} is mine!", "got it, {tile} is mine now", "won {tile} 🙌"],
  tradeDone: ["good trade, {name}", "pleasure doing business, {name}", "deal done 🤝"],
  tradeRefused: ["fair enough", "no worries, {name}", "ok, maybe later"],
  bankruptSelf: ["well, that's me done 😅", "I'm out, good game", "bankrupt… nicely played"],
  bankruptOther: ["oh no, {name} is out", "{name} is out of the game", "rip {name}"],
  win: ["yay, I won! 🎉", "gg, I won this one", "that went well 😄"],
  winOther: ["gg {name}", "well played, {name}!", "congrats {name} 🎉"],
  // Answers to what people say.
  hi: ["hi!", "hey 👋", "hello!", "hi there"],
  goodLuck: ["gl!", "you too!", "good luck 🍀", "thanks, gl"],
  goodGame: ["gg", "gg, well played", "good game!"],
  laugh: ["haha", "lol", "😄", "hehe"],
  called: ["yes?", "hm? I'm here", "you called?", "yep"],
  areYouBot: ["yep, I'm a bot 🤖"],
} as const satisfies Record<string, readonly string[]>;

export type Topic = keyof typeof LINES;

/** How likely a bot is to say something about each moment (before its chattiness). */
const CHANCE: Record<Topic, number> = {
  start: 0.6,
  rentPaid: 0.35,
  rentReceived: 0.25,
  setSelf: 0.5,
  setOther: 0.25,
  jailSelf: 0.3,
  jailOther: 0.15,
  auctionStart: 0.08,
  auctionWon: 0.3,
  tradeDone: 0.4,
  tradeRefused: 0.3,
  bankruptSelf: 0.8,
  bankruptOther: 0.5,
  win: 0.9,
  winOther: 0.7,
  hi: 0.7,
  goodLuck: 0.7,
  goodGame: 0.7,
  laugh: 0.25,
  called: 0.9,
  areYouBot: 1,
};

/** What fills the slots of a line. */
export interface Slots {
  name?: string;
  tile?: string;
  /** Written as the game writes money: "$250". */
  amount?: string;
  jail?: ThemeWords["jail"];
}

/** A line with its slots filled. */
export function fill(template: string, slots: Slots): string {
  return template
    .replace("{name}", slots.name ?? "")
    .replace("{tile}", slots.tile ?? "")
    .replace("{jail}", slots.jail?.place ?? "")
    .replace("{the jail}", slots.jail?.the ?? "")
    .replace("{amount}", slots.amount ?? "");
}

/**
 * How much a bot writes, from 0 (never, unless asked if it is a bot) to 1,
 * always the same for the same seat (so a bot is the same after a takeover).
 */
export function chattiness(seatId: PlayerId): number {
  const holder = { rng: seedRng(`chat ${seatId}`) };
  const roll = nextRandom(holder);
  if (roll < 0.2) return 0;
  return roll < 0.5 ? 0.35 : roll < 0.8 ? 0.7 : 1;
}

/** How long a bot "types" a line of this length. */
export function typingMs(text: string, random: () => number): number {
  return Math.round(Math.min(MAX_TYPING_MS, Math.max(MIN_TYPING_MS, MIN_TYPING_MS + [...text].length * 70 + random() * 400)));
}

/** Something worth a word, and who could say it (`only`: just those; else any bot). */
export interface Moment {
  topic: Topic;
  slots: Slots;
  only?: PlayerId[];
}

const nameOf = (state: GameState, id: PlayerId | string | null) => state.players.find((p) => p.id === id)?.name ?? "";

/** The moments in what just happened (`state` is the game after it): rent, sets, jail, auctions, trades, bankruptcy, the end. */
export function momentsOf(events: readonly GameEvent[], state: GameState, bots: readonly ChatBot[]): Moment[] {
  const isBot = (id: PlayerId) => bots.some((b) => b.id === id);
  const moments: Moment[] = [];
  const completedSet = (playerId: PlayerId, tileIndex: number) => {
    const tile = BOARD[tileIndex];
    return tile?.type === "property" && groupTiles(tile.group).every((i) => state.properties[i]?.owner === playerId) ? tileName(state, tileIndex) : null;
  };
  for (const event of events) {
    switch (event.type) {
      case "payment":
        if (event.reason === "rent" && event.amount >= BIG_RENT && event.from !== "bank" && event.from !== "pot" && event.to !== "bank" && event.to !== "pot") {
          if (isBot(event.from)) moments.push({ topic: "rentPaid", slots: { name: nameOf(state, event.to), amount: formatMoney(event.amount, state) }, only: [event.from] });
          if (isBot(event.to)) moments.push({ topic: "rentReceived", slots: { name: nameOf(state, event.from), amount: formatMoney(event.amount, state) }, only: [event.to] });
        }
        break;
      case "bought":
      case "auctionWon": {
        const set = completedSet(event.playerId, event.tileIndex);
        if (set) {
          moments.push(isBot(event.playerId) ? { topic: "setSelf", slots: { tile: set }, only: [event.playerId] } : { topic: "setOther", slots: { name: nameOf(state, event.playerId) } });
        }
        if (event.type === "auctionWon") {
          moments.push({ topic: "auctionWon", slots: { tile: tileName(state, event.tileIndex, "") }, only: isBot(event.playerId) ? [event.playerId] : undefined });
        }
        break;
      }
      case "auctionStarted":
        moments.push({ topic: "auctionStart", slots: { tile: tileName(state, event.tileIndex, "") } });
        break;
      case "wentToJail": {
        const { jail } = wordsOf(state);
        moments.push(isBot(event.playerId) ? { topic: "jailSelf", slots: { jail }, only: [event.playerId] } : { topic: "jailOther", slots: { name: nameOf(state, event.playerId), jail } });
        break;
      }
      case "tradeAccepted":
        for (const [bot, other] of [[event.from, event.to], [event.to, event.from]] as const) {
          if (isBot(bot) && !isBot(other)) moments.push({ topic: "tradeDone", slots: { name: nameOf(state, other) }, only: [bot] });
        }
        break;
      case "tradeDeclined":
        if (isBot(event.from) && !isBot(event.to)) moments.push({ topic: "tradeRefused", slots: { name: nameOf(state, event.to) }, only: [event.from] });
        break;
      case "wentBankrupt":
        moments.push(isBot(event.playerId) ? { topic: "bankruptSelf", slots: {}, only: [event.playerId] } : { topic: "bankruptOther", slots: { name: nameOf(state, event.playerId) } });
        break;
      case "gameOver":
        moments.push(isBot(event.winnerId) ? { topic: "win", slots: {}, only: [event.winnerId] } : { topic: "winOther", slots: { name: nameOf(state, event.winnerId) } });
        break;
      default:
        break;
    }
  }
  return moments;
}

/** What a person's message is about, from words alone. Several may apply. */
export function topicsOf(text: string): Topic[] {
  const topics: Topic[] = [];
  if (/\b(are|r)\s+(you|u|ya)\s+(a\s+|an\s+|the\s+)?(bot|robot|ai|computer|human|real|person|machine)\b/i.test(text) || /\b(bot|robot|ai)\b.*\?|\?.*\b(bot|robot|ai)\b/i.test(text)) topics.push("areYouBot");
  if (/\b(hi|hello|hey|hiya|yo|sup|hola)\b/i.test(text)) topics.push("hi");
  if (/\b(gl|hf)\b|good luck|have fun/i.test(text)) topics.push("goodLuck");
  if (/\bgg\b|good game|well played|\bwp\b/i.test(text)) topics.push("goodGame");
  if (/\b(lol|lmao|rofl|haha+|hehe)\b/i.test(text)) topics.push("laugh");
  return topics;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Keeps a room's bots from talking too much, and picks what they say. One per room, held by the bot runner. */
export class BotChatter {
  private roomFree = -Infinity;
  private readonly botFree = new Map<PlayerId, number>();

  /** A number from 0 up to 1: the browser's own random, not the game's (a bot's talk is not a rule). */
  constructor(private readonly random: () => number) {}

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)]!;
  }

  /** Whether this bot may speak now (`room`: also the room's gap). */
  private free(bot: ChatBot, now: number, room: boolean): boolean {
    return now >= (this.botFree.get(bot.id) ?? -Infinity) && (!room || now >= this.roomFree);
  }

  /** Reserves the slot and makes the line; `wait` is how long before it starts to "type". */
  private say(bot: ChatBot, topic: Topic, slots: Slots, now: number, wait = 0): Utterance {
    const text = fill(this.pick(LINES[topic]), slots);
    const delay = wait + typingMs(text, this.random);
    // The gaps run from when the line appears.
    this.roomFree = now + delay + ROOM_GAP_MS;
    this.botFree.set(bot.id, now + delay + BOT_GAP_MS);
    return { botId: bot.id, text, typingMs: delay };
  }

  /**
   * A bot's line appeared in the chat (whoever sent it): it counts toward the
   * limits. Every browser hears every line, so a browser that takes over the
   * bots knows what was said before.
   */
  heard(botId: PlayerId, now: number): void {
    this.roomFree = Math.max(this.roomFree, now + ROOM_GAP_MS);
    this.botFree.set(botId, Math.max(this.botFree.get(botId) ?? -Infinity, now + BOT_GAP_MS));
  }

  /** The game starts: now and then a bot wishes everyone luck. */
  start(bots: readonly ChatBot[], now: number): Utterance | null {
    return this.speakAbout([{ topic: "start", slots: {} }], bots, now);
  }

  /** What just happened in the game (`state` is the game after it): maybe a bot says something. */
  reactTo(events: readonly GameEvent[], state: GameState, bots: readonly ChatBot[], now: number): Utterance | null {
    return this.speakAbout(momentsOf(events, state, bots), bots, now);
  }

  private speakAbout(moments: readonly Moment[], bots: readonly ChatBot[], now: number): Utterance | null {
    for (const moment of moments) {
      const able = bots.filter((bot) => (!moment.only || moment.only.includes(bot.id)) && chattiness(bot.id) > 0 && this.free(bot, now, true));
      if (able.length === 0) continue;
      const bot = this.pick(able);
      if (this.random() < CHANCE[moment.topic] * chattiness(bot.id)) return this.say(bot, moment.topic, moment.slots, now);
    }
    return null;
  }

  /**
   * A person said something: a bot may answer. Asked whether it is a bot, it says
   * so (a silent bot too, at most once a minute, and after the room's gap); a bot
   * called by name answers first. Never a reply to a bot's own line.
   */
  reply(message: { from: PlayerId; text: string }, bots: readonly ChatBot[], now: number): Utterance | null {
    if (bots.some((bot) => bot.id === message.from)) return null;
    const called = bots.filter((bot) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(bot.name)}($|[^\\p{L}\\p{N}])`, "iu").test(message.text));
    const topics = topicsOf(message.text);
    if (topics.includes("areYouBot")) {
      const able = (called.length > 0 ? called : bots).filter((bot) => this.free(bot, now, false));
      if (able.length > 0) return this.say(this.pick(able), "areYouBot", {}, now, Math.max(0, this.roomFree - now));
      return null;
    }
    const about: Topic[] = topics.length > 0 ? topics : called.length > 0 ? ["called"] : [];
    for (const topic of about) {
      const able = (called.length > 0 ? called : bots).filter((bot) => chattiness(bot.id) > 0 && this.free(bot, now, true));
      if (able.length === 0) continue;
      const bot = this.pick(able);
      if (this.random() < CHANCE[topic] * (called.includes(bot) ? 1 : chattiness(bot.id))) return this.say(bot, topic, {}, now);
    }
    return null;
  }
}

/** The length of the longest line a bot can say, with the longest possible name and amount and the longest tile of any theme (a test checks it fits a chat message). */
export function longestLine(): number {
  const longestName = "W".repeat(20);
  let longest = 0;
  for (const words of Object.values(WORDS)) {
    const { tiles, jail } = words;
    const longestTile = tiles.reduce((a, name) => (name.length > a.length ? name : a), "");
    for (const line of Object.values(LINES).flat()) {
      longest = Math.max(longest, [...fill(line, { name: longestName, tile: longestTile, amount: moneyIn(words, 99_999), jail })].length);
    }
  }
  return longest;
}
