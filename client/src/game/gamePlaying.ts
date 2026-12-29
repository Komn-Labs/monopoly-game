/**
 * What the game screen needs from a game in progress, local or online. The
 * local game (`useLocalGame`) and the online game (`useOnlineGame`) both give
 * it, so the same screens play both.
 */
import type { CallControl } from "../panels/CallBar.js";
import type { ChatMessage, DiceRoll, GameAction, GameState, PlayerId, ReportReason, TurnActionType } from "@game/shared";
import type { Stranger } from "./blocked.js";
import type { AwaySummary } from "./awaySummary.js";
import type { LogEntry } from "./log.js";
import type { Message } from "./playMove.js";
import type { Effect } from "./effects.js";
import type { Tumble } from "./diceTumble.js";
import type { VanState } from "./policeVan.js";
import type { Travel } from "../board/travel.js";
import type { Viewer } from "./viewer.js";

export interface GamePlaying {
  status: "playing";
  /** The player this screen plays: null on one screen, where it plays every player. */
  me: Viewer;
  /** Online: looking at the game without a seat (`me` is `NOBODY`): no buttons, and leaving is just stopping. */
  watching?: boolean;
  /** The engine's state (the truth). */
  state: GameState;
  /** What the players see now; catches up with `state` as events play. */
  view: GameState;
  dice: DiceRoll;
  rolling: boolean;
  /** How each die is moving while they roll. */
  tumble: Tumble | null;
  /** Events are playing: no actions until they finish. */
  busy: boolean;
  /** Turn actions (roll, buy, …) the current player can take now (none while busy). */
  available: TurnActionType[];
  log: LogEntry[];
  /** Goes up with each new game, so the screen starts afresh. */
  gameNumber: number;
  /** The game has just been won here: celebrate (not after a refresh). */
  celebrate: boolean;
  endCelebration: () => void;
  /** A new game at once, with the same players and settings; not offered online. */
  playAgain?: () => void;
  error: string | null;
  /** Online: the moves arrived out of order, so this screen's game can't go on until a reload replays it. */
  outOfStep?: boolean;
  /** The seed that replays a local game; online it replays nothing, so there is none. */
  seed: string | null;
  /** A card just drawn, or another message: playback waits for it to be read. */
  card: Message | null;
  /** The police van, while it fetches a player from the Go to Jail tile. */
  van: VanState | null;
  /** A piece with legs on its way to its tile. */
  travel: Travel | null;
  /** Tiles just bought, built on and so on. */
  effects: Effect[];
  /** How trade offers just ended, as sentences; cleared by a new offer or when the turn passes. */
  news: string[];
  dismissNews: () => void;
  /**
   * Take an action: a turn action by name ("roll") or a whole action. On one
   * screen it is taken for the current player, or for `playerId` when given
   * (a bid, an answer to an offer). Online it is always taken for `me`.
   */
  act: (action: TurnActionType | GameAction, playerId?: string) => Promise<void>;
  /** Leave this game: back to the setup screen, or out of the room. */
  leaveGame: () => void;
  /** Online: the trade offer each other player has open now, by player. */
  looking?: Readonly<Record<PlayerId, number>>;
  /** Online: tell the others which offer this player has open (null: none). */
  lookAt?: (offerId: number | null) => void;
  /** Online: whose connection is lost, and the turn clock. */
  connections?: Connections;
  /** Online: the room's chat. */
  chat?: ChatView;
  /** Online: what the player missed while away, to be told once (13.4); null: nothing to say. */
  away?: AwaySummary | null;
  dismissAway?: () => void;
}

/** The room's chat, for the player at this screen. */
export interface ChatView {
  /** Oldest first. */
  messages: readonly ChatMessage[];
  /** This screen's player (their lines read "You"). */
  me: PlayerId;
  /** A watcher: reads the chat, can't write in it. */
  readOnly?: boolean;
  /** What the player is writing: kept outside the panel, which goes when its sheet closes or the screen is turned. */
  draft?: { current: string };
  /** Say something: resolves to why the server refused it, or null once it is sent. */
  send: (text: string) => Promise<string | null>;
  /** Send a voice message: resolves to why the server refused it, or null. */
  sendVoice: (clip: { audio: ArrayBuffer; mime: string; ms: number }) => Promise<string | null>;
  /** The room's live chat (left out in tests that don't need it). */
  call?: CallControl;
  /** Blocking and reporting the others (left out in tests that don't need it). `messages` has none of a blocked player's. */
  safety?: ChatSafety;
}

/** Blocking and reporting (SPEC.md Part 2, C4). */
export interface ChatSafety {
  /** Those this player can block or report: people, never bots. */
  people: readonly Stranger[];
  blocked: ReadonlySet<PlayerId>;
  setBlocked: (id: PlayerId, blocked: boolean) => void;
  /** Resolves to why the report couldn't be sent, or null once it has arrived. */
  report: (report: { playerId: PlayerId; reason: ReportReason; messageId?: number }) => Promise<string | null>;
}

/** Online: whose connection is lost, and how long the server waits for them (SPEC.md Part 2, C2). */
export interface Connections {
  /** Players whose connection is lost, as the server sees it. */
  away: readonly PlayerId[];
  /** The player the game waits for, and when the server removes them (`Date.now()` time); null for nobody. */
  clock: { playerId: PlayerId; removeAt: number; reason: "idle" | "disconnected"; canExtend: boolean } | null;
  /** Give the player whose connection is lost the extra minute. */
  extend: () => void;
  /** The vote to kick the player who isn't playing, while one is open. */
  kick: KickView | null;
}

/** The open vote to kick a player, as this player sees it. */
export interface KickView {
  /** The player being voted on. */
  playerId: PlayerId;
  /** How many of the `needed` players (all the others still in the game) have agreed. */
  votes: number;
  needed: number;
  /** This player has voted. */
  voted: boolean;
  /** This player may vote now. */
  canVote: boolean;
  vote: () => void;
}
