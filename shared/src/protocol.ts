/**
 * The messages between browsers and the server, typed once for both sides, so
 * a wrong message name or payload is a type error in the client and the server.
 *
 * The server has no rules of its own (SPEC.md Part 2, C). It keeps rooms, orders
 * the moves the engine allows and sends each one to everyone in the room with who sent it and a
 * fresh random value. Every browser applies the moves itself with
 * `applyAction`, so no message carries a game state.
 *
 * A request that can fail takes a reply callback as its last argument
 * and is answered with a `Reply`. wire.ts says how they travel.
 */
import type { GameAction } from "./actions.js";
import type { GameSettings, RoomRules } from "./config.js";
import type { ThemeId } from "./themes.js";
import type { PlayerId, RemovalReason } from "./types.js";

/** A player's place in a room; the same fields `createGame` takes for a player. */
export interface Seat {
  /** Made by the server; the player's id in the game. */
  id: PlayerId;
  /** Unique in the room, ignoring case. */
  name: string;
  /** A PLAYER_COLORS value, unique in the room. */
  color: string;
  /** A computer player, added by the host (`room:addBot`): it has no connection or token, and the room's bot runner plays for it. */
  bot?: true;
}

/**
 * Who can find a room (SPEC.md Part 2, C2). A public room is in the room list
 * for anyone to join or watch; a private one is found only by its code or
 * link, so its code is longer and harder to guess.
 */
export type RoomVisibility = "public" | "private";

export const ROOM_VISIBILITIES: readonly RoomVisibility[] = ["public", "private"];

/** A recorded voice message. */
export interface VoiceClip {
  /** One of VOICE_MIME_TYPES (no codec part). */
  mime: string;
  /** How long it lasts, in milliseconds, at most MAX_VOICE_MS (as its sender's browser measured it). */
  ms: number;
  /** The recording; null once it is too old to be kept (it is not sent to players who arrive later). */
  audio: ArrayBuffer | Uint8Array | null;
}

/** One line of a room's chat, as the server sends it to everyone in the room. */
export interface ChatMessage {
  /** 1 for the room's first message, then one more each time. */
  id: number;
  /** The seat that sent it, from their connection: never from the message. */
  from: PlayerId;
  /** The sender's name when they sent it. */
  name: string;
  /** Plain text, trimmed, with no line breaks, at most MAX_CHAT_LENGTH characters; empty for a voice message. */
  text: string;
  /** Set for a voice message. */
  voice?: VoiceClip;
  /** When the server got it (ms since 1970). */
  at: number;
}

/** Why a player reports another (SPEC.md Part 2, C4), and how it reads to them and to the team. */
export const REPORT_REASONS = {
  bullying: "Insults or bullying",
  hate: "Hate speech",
  sexual: "Sexual content",
  threats: "Threats or violence",
  child: "A child may be in danger",
  spam: "Spam or adverts",
  other: "Something else",
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

/** How many of the reported player's latest written messages go with a report. */
export const REPORT_MESSAGES = 10;

/** Someone in the room's live chat (SPEC.md Part 2, C3). */
export interface CallMember {
  id: PlayerId;
  name: string;
  /** Goes up with every join, so a player who joins again is a new connection. Of two browsers, the one that joined last calls the other. */
  session: number;
  muted: boolean;
}

/** One way to reach a browser, as WebRTC describes it. */
export interface CallCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}

/** What two browsers in the live chat tell each other, through the server, to connect directly. */
export type CallSignal = { description: { type: "offer" | "answer"; sdp: string } } | { candidates: CallCandidate[] };

/** A server that helps browsers connect (as RTCPeerConnection takes it): one that tells them their address, or, with a password, a relay. */
export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/** What a browser needs to talk in the live chat. */
export interface CallJoined {
  session: number;
  iceServers: IceServer[];
  /** A public room: voices go only through the relay, so strangers don't see each other's internet address. */
  relayOnly: boolean;
}

/** A room as everyone in it (players and watchers) sees it: the host's choices and the seats. */
export interface Room {
  /** Letters only: four for a public room ("KXBW"), six for a private one. */
  code: string;
  visibility: RoomVisibility;
  /** How many players this room takes, from MIN_PLAYERS to MAX_PLAYERS. */
  maxPlayers: number;
  /** In the order players joined. */
  seats: Seat[];
  /** The seat that runs the room: its creator, then the longest-seated player. */
  hostId: PlayerId;
  /**
   * The house rules the game will start with: the defaults until the host
   * changes them (`room:settings`). Everyone in the room sees them.
   */
  settings: RoomRules;
  /** Whether the host has started the game; nobody can join after that. */
  started: boolean;
  /**
   * Seats whose connection is lost: the seat is kept for the player to come
   * back to (with the secret token from `Joined`). Before the game starts, a
   * seat that stays away for a while is given up.
   */
  away: PlayerId[];
  /**
   * While the room has bots: the person (never a bot) whose browser plays for
   * all of them (docs/BOTS.md, section 8). It is the host at first; when that
   * person leaves or loses the connection, the longest-seated connected person
   * takes over, and it does not go back when the first one returns. Left out
   * while the room has no bots, or when nobody is connected.
   */
  botRunner?: PlayerId;
}

/** A public room as the room list shows it, to join or (once started) to watch. */
export interface RoomListing {
  code: string;
  /** The host's name. */
  host: string;
  /** The seats taken, bots included. */
  players: number;
  /** How many of those seats are computer players. */
  bots: number;
  maxPlayers: number;
  /** Started: nobody can join, but anyone can watch. */
  started: boolean;
  /** The board it is, or will be, played on: the host's choice. */
  themeId: ThemeId;
}

/** Why the room store refused a request. */
export type RoomErrorReason =
  | "bad-settings"
  | "bad-name"
  | "name-taken"
  | "not-found"
  | "full"
  | "no-free-code"
  /** Too many wrong room codes from this connection lately; wait and try again. */
  | "too-many-guesses"
  /** Restoring a game after a server restart: this browser's moves differ from the room's, so the game ends. */
  | "moves-differ"
  /** The server holds as many rooms as it will; try again later. */
  | "server-busy"
  /** Restoring a game after a restart: the copy wasn't made by this server (its signature or token is wrong). */
  | "bad-copy"
  /** Too many messages from this connection lately; slow down. */
  | "too-fast"
  /** Only the server sends this move (removing a player, closing an auction). */
  | "server-only"
  /** Not allowed now, e.g. the extra minute when it isn't offered. */
  | "not-allowed"
  /** The game's rules refuse this move now; the message is the engine's reason. */
  | "against-rules";

/** Why the server refused a request: a room reason, or one about the request itself. */
export type ErrorCode =
  | RoomErrorReason
  /** The message's payload has the wrong shape. */
  | "bad-message"
  /** The request needs a seat in a room, and the player has none. */
  | "not-in-room"
  /** The player already has a seat or is watching a room; leave that room first. */
  | "already-in-room"
  /** Only the host may do this. */
  | "not-host"
  /** The room's game has already started. */
  | "game-started"
  /** The room's game hasn't started yet. */
  | "game-not-started"
  /** Starting a game needs at least MIN_PLAYERS seats. */
  | "too-few-players"
  /** Another seat in the room already has that colour. */
  | "color-taken"
  /** Something went wrong on the server. */
  | "server-error";

/** A refused request: a code for the program, a message to show the player. */
export interface ServerError {
  code: ErrorCode;
  message: string;
}

/** The answer to a request that can fail: what it gives back, or why it was refused. */
export type Reply<T extends object = object> = ({ ok: true } & T) | { ok: false; error: ServerError };

/** Sent to a request as its last argument; the server calls it once. */
export type ReplyTo<T extends object = object> = (reply: Reply<T>) => void;

/**
 * What creating or joining a room gives back: the room, the player's own
 * seat, and the seat's secret token. The browser keeps the token (and nobody
 * else gets it) to come back to the seat after a refresh or a lost connection.
 */
export interface Joined {
  room: Room;
  seatId: PlayerId;
  token: string;
}

/** A game so far: how it began and its moves in order. */
export interface GameSoFar {
  start: GameStart;
  moves: Move[];
}

/** What coming back to a seat gives back: the seat, and the game so far to replay (null before the start). */
export interface Rejoined extends Joined {
  game: GameSoFar | null;
}

/**
 * What a browser kept of its room, sent after a server restart, when the
 * server no longer knows the room (SPEC.md Part 2, C: "If the server
 * restarts"). The first browser back opens the room again from it; the next
 * ones are checked against it.
 */
export interface RoomBackup {
  /** The room as this browser last saw it: its code, kind, size and host. */
  room: Room;
  seatId: PlayerId;
  token: string;
  game: GameSoFar;
}

/**
 * What watching a room gives back: the room, and its game so far (null before
 * the host starts it). The watcher then gets every update and move, as the
 * players do, but has no seat and so can send no moves.
 */
export interface Watching {
  room: Room;
  game: GameSoFar | null;
}

/**
 * Sent to everyone in the room when the host starts the game. Each browser
 * starts the game with `startOnlineGame`, so all start from the same state.
 */
export interface GameStart {
  /** The players in turn order. */
  seats: Seat[];
  settings: Partial<GameSettings>;
  /**
   * Seeds the new game's generator, so every browser starts from the same
   * state. It predicts nothing: `applyMove` reseeds the generator from each
   * move's `random` before the move runs.
   */
  seed: string;
  /** Proof that the server made this start (only when it holds a key); a browser keeps it with the game and sends it back to restore. */
  sig?: string;
}

/** The server's random values are whole numbers from 0 up to (not including) this. */
export const MOVE_RANDOM_LIMIT = 2 ** 32;

/**
 * The turn clock, as the server tells everyone in the room (SPEC.md Part 2,
 * C2): whom the game waits for, and when the server will remove them unless
 * they play (or come back). Null while the game waits for nobody (an auction,
 * or the game is over).
 */
export interface ClockView {
  playerId: PlayerId;
  /** Milliseconds until the server removes them, counted from when this arrives. */
  removeInMs: number;
  /** Why they would be removed: the connection is lost, or they aren't playing. */
  reason: Extract<RemovalReason, "idle" | "disconnected">;
  /** Whether another player may give them the extra minute now (`clock:extend`). */
  canExtend: boolean;
}

/** A move as the server sends it to everyone in the room, the sender included. */
export interface Move {
  /** The move's place in the game: 1 for the first, then one more each time. */
  seq: number;
  /** Who sent it, from their connection: never from the message. SERVER_ID for the server's own moves (removing a player, closing an auction). */
  playerId: PlayerId;
  action: GameAction;
  /** A fresh random whole number, 0 ≤ random < MOVE_RANDOM_LIMIT: `applyMove` seeds the dice and cards this move needs from it. */
  random: number;
  /** Proof that the server sent this move in this game (only when it holds a key); kept with the move and sent back to restore. */
  sig?: string;
}

/** Where a browser can be reached while its page is hidden (Web Push): its own address at the browser maker's service, and the two keys a notice is encrypted with. */
export interface PushAddress {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Why a player whose page is hidden is called back (13.9). How it reads is the page's (client/src/app/notices.ts). */
export type Notice =
  /** The host started the game; `yourTurn`: this player is the first. */
  | { kind: "started"; code: string; yourTurn: boolean }
  | { kind: "turn"; code: string }
  /** Someone of this name offers them a trade. */
  | { kind: "offer"; code: string; from: string }
  /** The server removes them in so many seconds, unless they play. */
  | { kind: "clock"; code: string; seconds: number };

export interface ClientToServerEvents {
  "ping": () => void;
  /** The key a browser needs to make a `PushAddress` this server can send to; null: this server sends no notifications. */
  "push:key": (reply: ReplyTo<{ key: string | null }>) => void;
  /** Players only: call this player back here when the game needs them and their page is hidden. Kept with the seat, in memory, until `push:off`. Said again after coming back to a seat. */
  "push:on": (request: PushAddress, reply: ReplyTo) => void;
  "push:off": (reply: ReplyTo) => void;
  /** Whether the player looks at the game: said each time the page is hidden or shown. A page that has just taken a seat counts as shown, one with no connection as hidden. */
  "page:looking": (request: { looking: boolean }) => void;
  /** Open a room with yourself in the first seat, as its host. */
  "room:create": (request: { name: string; maxPlayers: number; visibility: RoomVisibility }, reply: ReplyTo<Joined>) => void;
  /**
   * Take the next seat in the room with this code (case doesn't matter). `ticket` is a secret the browser makes up: asking again
   * with the same one, when the connection went before the answer came, gives that same seat (and its game, if it began meanwhile).
   */
  "room:join": (request: { code: string; name: string; ticket?: string }, reply: ReplyTo<Rejoined>) => void;
  /** Watch the room with this code, without a seat: public or private, started or not. */
  "room:watch": (request: { code: string }, reply: ReplyTo<Watching>) => void;
  /**
   * Come back to your seat after a refresh or a lost connection, with the
   * secret token from `Joined`. `moves` is how many moves of the game the
   * browser has. `seatId` with its token proves the seat even to a server that
   * lost the room, so coming back never counts as a wrong room code. Refused with `not-found` if the server lost the room, or some
   * of those moves, in a restart: then send `room:restore`.
   */
  "room:rejoin": (request: { code: string; seatId?: PlayerId; token: string; moves?: number }, reply: ReplyTo<Rejoined>) => void;
  /**
   * After a server restart: open the room again from this browser's copy, or,
   * if another browser already did, take your seat in it. Refused with
   * `moves-differ` if the copies don't match: then the game is over.
   */
  "room:restore": (request: RoomBackup, reply: ReplyTo<Rejoined>) => void;
  /**
   * Say something to the room, before or during the game. Players only (a
   * watcher reads). Refused with `bad-message` if it isn't text, is empty or is
   * longer than MAX_CHAT_LENGTH. Not a move: no game changes, and a message is
   * kept only in the server's memory (the latest CHAT_HISTORY). `as` is a bot's
   * id: the line is then the bot's, accepted only from the room's bot runner (as
   * for `game:move`). Bots send no voice messages.
   */
  "chat:send": (request: { text: string; as?: PlayerId }, reply: ReplyTo) => void;
  /**
   * Send a voice message to the room (same rules as `chat:send` about who may).
   * Refused with `bad-message` unless `audio` is binary of at most
   * MAX_VOICE_BYTES in one of VOICE_MIME_TYPES (checked by its first bytes),
   * and `ms` is a whole number of at most MAX_VOICE_MS.
   */
  "chat:voice": (request: { audio: ArrayBuffer | Uint8Array; mime: string; ms: number }, reply: ReplyTo) => void;
  /**
   * Report a person in the room, or one who wrote in its chat and left, to the
   * people who run the game; `messageId` is the message it is about. Players and
   * watchers. What they wrote comes from the server's own chat, never from this
   * message. `ok` once the report has arrived. Refused with `not-allowed` for a
   * bot or oneself, and `server-busy` when it can't be passed on now.
   */
  "chat:report": (request: { playerId: PlayerId; reason: ReportReason; messageId?: number }, reply: ReplyTo) => void;
  /** Join the room's live chat, or join it again after a lost connection. Players only. Everyone gets `call:members`. */
  "call:join": (request: { muted: boolean }, reply: ReplyTo<CallJoined>) => void;
  /** Leave the live chat. Leaving the room or losing the connection does it too. */
  "call:leave": () => void;
  "call:mute": (request: { muted: boolean }) => void;
  /** Tell one browser in the live chat (by its session) how to connect to this one. */
  "call:signal": (request: { to: number; signal: CallSignal }) => void;
  /** Give the player whose connection is lost the extra minute (only another player, when `ClockView.canExtend`). */
  "clock:extend": (reply: ReplyTo) => void;
  /** Give up your seat, or stop watching. During a game the server takes you out of it ("left"). */
  "room:leave": (reply: ReplyTo) => void;
  /**
   * Host only, before the start: add a computer player in the next seat, with a
   * random name and the first free colour. Refused with `full` when the room
   * has no seat left. Everyone gets `room:updated`.
   */
  "room:addBot": (reply: ReplyTo) => void;
  /** Host only, before the start: take a bot out of its seat. Everyone gets `room:updated`. */
  "room:removeBot": (request: { seatId: PlayerId }, reply: ReplyTo) => void;
  /** The public rooms: those waiting for players first, then those being played. */
  "rooms:list": (reply: ReplyTo<{ rooms: RoomListing[] }>) => void;
  /**
   * Choose your colour before the game starts. Refused with `color-taken` if
   * another seat has it, `bad-message` if it isn't one of PLAYER_COLORS, and
   * `game-started` once the host has started. Everyone gets `room:updated`.
   */
  "seat:color": (request: { color: string }, reply: ReplyTo) => void;
  /**
   * Host only, before the start: change the room's house rules, or its size
   * (`maxPlayers`, not below the seats taken). Each value must be one the host
   * may choose (`onlineSettingsProblem`), else `bad-settings`; an unknown
   * setting or a wrong type is `bad-message`. Everyone gets `room:updated`.
   */
  "room:settings": (request: { settings: Partial<GameSettings> }, reply: ReplyTo) => void;
  /** Host only: start the room's game, with the room's settings as everyone sees them. */
  "game:start": (reply: ReplyTo) => void;
  /**
   * Send a move. `ok` means the rules allow it and the server has put it in
   * order; it then arrives as a `game:move`. Refused with `against-rules` when
   * the rules don't allow it (any more): then nobody else hears of it.
   * `as` is a bot's id: the move is then that bot's, and the server accepts it
   * only from the room's bot runner (`Room.botRunner`), for a bot seat of that
   * room; else `not-allowed`.
   */
  "game:move": (request: { action: GameAction; as?: PlayerId }, reply: ReplyTo<{ seq: number }>) => void;
  /**
   * Which trade offer this player has open now (null: none), so its sender can
   * see it is being looked at. Not a move: nothing in the game changes.
   */
  "offer:looking": (request: { offerId: number | null; as?: PlayerId }) => void;
}

export interface ServerToClientEvents {
  "pong": (serverTime: number) => void;
  /** The room changed: someone joined or left, the host changed, or the game started. */
  "room:updated": (room: Room) => void;
  /**
   * The room closed: to watchers when the last player leaves, and to everyone
   * when the game can't go on (the copies of the moves differed after a server
   * restart). The message can be shown to the player.
   */
  "room:closed": (closed: { code: string; message: string }) => void;
  /** The same seat was opened in another tab or browser, which has it now. */
  "seat:replaced": () => void;
  /** The turn clock changed: someone moved, lost or got back the connection, or was given the extra minute. */
  "room:clock": (clock: ClockView | null) => void;
  /** Someone in the room said something. */
  "chat:message": (message: ChatMessage) => void;
  /** The room's latest messages, sent to a player or watcher who has just arrived or come back (they replace what it had). */
  "chat:history": (messages: ChatMessage[]) => void;
  /** Who is in the live chat now; also sent to a player or watcher who arrives while someone is. */
  "call:members": (members: CallMember[]) => void;
  /** From another browser in the live chat (by its session), for this one. */
  "call:signal": (message: { from: number; signal: CallSignal }) => void;
  /** The host started the game. */
  "game:started": (start: GameStart) => void;
  /** The next move, in order. */
  "game:move": (move: Move) => void;
  /** Another player opened a trade offer, or closed it (null). */
  "offer:looking": (look: OfferLook) => void;
}

/** Which trade offer a player has open (null: none). */
export interface OfferLook {
  playerId: PlayerId;
  offerId: number | null;
}

/**
 * A page says which version of the game it runs when it connects. All players
 * in a room must run the same rules, so a page with another version is refused
 * with `OLD_VERSION` and asked to reload. A development build says
 * `DEV_VERSION`, which is never refused.
 */
export const DEV_VERSION = "dev";

/** The connection error's message for a page with another game version. */
export const OLD_VERSION = "old-version";

/** Whether a page with `page` may play on a server with `server`: the same version, or a development build. */
export const versionsMatch = (page: unknown, server: string): boolean =>
  page === server || page === DEV_VERSION || server === DEV_VERSION;
