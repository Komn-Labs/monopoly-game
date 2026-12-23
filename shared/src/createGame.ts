import { BOARD, isOwnable } from "./board.js";
import {
  DEFAULT_SETTINGS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type GameSettings,
} from "./config.js";
import { freshDeck } from "./cards.js";
import { randomSeed, seedRng } from "./rng.js";
import { recordChances } from "./rules/winning.js";
import { isThemeId } from "./themes.js";
import { SERVER_ID, type GameState, type PlayerId, type PropertyState } from "./types.js";

/** A player joining a new game. Turn order follows the order given. */
export interface NewPlayer {
  id: PlayerId;
  name: string;
  color: string;
  /** A computer player (see `Player.bot`). */
  bot?: true;
}

export interface CreateGameOptions {
  players: NewPlayer[];
  /** Changes to the default settings. */
  settings?: Partial<GameSettings>;
  /**
   * Seed for the dice and card shuffles: the same seed and the same actions
   * always give the same game. Leave it out for a random one. The server should
   * pass a strong random seed (e.g. `crypto.randomUUID()`).
   */
  seed?: string;
}

/** Thrown when a game can't be created from the given players and settings. */
export class GameSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameSetupError";
  }
}

/** Create a new game: everyone on Start with the starting cash, first player to roll. */
export function createGame({ players, settings: overrides, seed = randomSeed() }: CreateGameOptions): GameState {
  const settings: GameSettings = { ...DEFAULT_SETTINGS, ...overrides };
  validateSettings(settings);
  validatePlayers(players, settings);

  const properties: Record<number, PropertyState> = {};
  for (const tile of BOARD) {
    if (isOwnable(tile)) {
      properties[tile.index] = { owner: null, buildings: 0, mortgaged: false };
    }
  }

  // Nothing is shuffled: a card is picked from its deck when it is drawn.
  const decks = { chance: freshDeck("chance"), chest: freshDeck("chest") };

  const game: GameState = {
    status: "playing",
    settings,
    players: players.map((p) => ({
      id: p.id,
      name: p.name.trim(),
      color: p.color,
      cash: settings.startingCash,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: [],
      onHoliday: false,
      // The starting money is the first round's earnings (Income Tax); after the first turn it is an asset.
      incomeThisRound: settings.startingCash,
      bankrupt: false,
      removed: null,
      ...(p.bot ? { bot: true as const } : {}),
    })),
    currentPlayerIndex: 0,
    turn: { number: 1, doublesCount: 0, lastRoll: null, rollAgain: false, stage: { type: "awaitingRoll" } },
    properties,
    holidayPot: 0,
    offers: [],
    nextOfferId: 1,
    debts: [],
    kick: null,
    winnerId: null,
    outOrder: [],
    history: [],
    rng: seedRng(seed),
    decks,
  };
  recordChances(game);
  return game;
}

function validateSettings(settings: GameSettings): void {
  const { maxPlayers, startingCash, themeId } = settings;
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
    throw new GameSetupError(`Max players must be a whole number from ${MIN_PLAYERS} to ${MAX_PLAYERS}`);
  }
  if (!Number.isInteger(startingCash) || startingCash <= 0) {
    throw new GameSetupError("Starting cash must be a whole number above 0");
  }
  if (!isThemeId(themeId)) throw new GameSetupError("That theme doesn't exist");
}

/** Used in payment events for money going to or from the bank and the Holiday pot, and for the server's moves. */
const RESERVED_IDS = ["bank", "pot", SERVER_ID];

function validatePlayers(players: NewPlayer[], settings: GameSettings): void {
  if (players.length < MIN_PLAYERS) {
    throw new GameSetupError(`A game needs at least ${MIN_PLAYERS} players`);
  }
  if (players.length > settings.maxPlayers) {
    throw new GameSetupError(`This game allows at most ${settings.maxPlayers} players`);
  }

  const ids = new Set<string>();
  const names = new Set<string>();
  const colors = new Set<string>();
  for (const player of players) {
    const name = player.name.trim();
    if (!player.id) throw new GameSetupError("Every player needs an id");
    if (RESERVED_IDS.includes(player.id)) {
      throw new GameSetupError(`"${player.id}" can't be used as a player id`);
    }
    if (!name) throw new GameSetupError("Every player needs a name");
    if (name.length > MAX_NAME_LENGTH) {
      throw new GameSetupError(`Names can be at most ${MAX_NAME_LENGTH} characters: "${name}"`);
    }
    if (ids.has(player.id)) throw new GameSetupError(`Two players have the id "${player.id}"`);
    if (names.has(name.toLowerCase())) throw new GameSetupError(`Two players are called "${name}"`);
    if (colors.has(player.color.toLowerCase())) {
      throw new GameSetupError(`Two players have the colour ${player.color}`);
    }
    ids.add(player.id);
    names.add(name.toLowerCase());
    colors.add(player.color.toLowerCase());
  }
}
