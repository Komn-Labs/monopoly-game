/** Every theme has all its words, they say what the rules do, and the engine and the bots use no others. */
import { describe, expect, it } from "vitest";
import {
  BOARD,
  BOARD_SIZE,
  BOT_STYLES,
  CARDS,
  CARD_DECKS,
  HOTEL,
  JAIL_INDEX,
  THEMES,
  TILE_ACTION_TYPES,
  WORDS,
  actionRejection,
  cardText,
  counted,
  createGame,
  deckName,
  emptySide,
  explainBotMove,
  formatMoney,
  plainMoney,
  tileName,
  type CardDeck,
  type GameAction,
  type GameState,
  type ThemeWords,
} from "./index.js";
import { fill, momentsOf, LINES } from "./bots/chat.js";
import { playGame, standardPlans } from "./testing/gameCheck.js";
import { atStage, giveSet, newGame, ownEverything } from "./testUtils.js";
import { MADE_UP, cityWordsIn, withWords } from "./testing/madeUpTheme.js";
import { KINGDOM_WORDS } from "./themes/kingdom.js";
import { LAST_ENCORE_WORDS } from "./themes/lastEncore.js";

/** Every theme's words. */
const ALL_WORDS: [name: string, words: ThemeWords][] = [...THEMES.map((t): [string, ThemeWords] => [t.name, WORDS[t.id]]), ["Crownmere", KINGDOM_WORDS]];

/** What is wrong with a theme's words. */
function problemsWith(words: ThemeWords): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, problem: string) => ok || problems.push(problem);

  need(words.tiles.length === BOARD_SIZE, `${words.tiles.length} tile names`);
  const places = new Map<string, number>();
  for (const tile of BOARD) {
    const name = words.tiles[tile.index] ?? "";
    need(name.trim() !== "", `tile ${tile.index} has no name`);
    if (tile.type === "chance" || tile.type === "chest") {
      need(name === words.decks[tile.type].name, `tile ${tile.index} is "${name}", its deck "${words.decks[tile.type].name}"`);
    } else {
      need(!places.has(name), `tiles ${places.get(name)} and ${tile.index} are both "${name}"`);
      places.set(name, tile.index);
    }
  }
  need(words.decks.chance.name !== words.decks.chest.name, "both decks have one name");

  for (const deck of CARD_DECKS) {
    const { cards } = words.decks[deck];
    need(cards.length === CARDS[deck].length, `${deck} has ${cards.length} card texts for ${CARDS[deck].length} cards`);
    need(new Set(cards).size === cards.length, `${deck} says one thing twice`);
    CARDS[deck].forEach(({ effect }, id) => {
      const says = cards[id] ?? "";
      const must = (part: string) => need(says.includes(part), `${deck} ${id} "${says}" doesn't say ${part}`);
      need(says.trim() !== "", `${deck} ${id} says nothing`);
      if (effect.kind === "moveTo") must(words.tiles[effect.tileIndex]!);
      // "Go to Jail" and "Go to the Dungeon": the place's name, or the word for it in a sentence.
      if (effect.kind === "goToJail") need([words.tiles[JAIL_INDEX]!, words.jail.place].some((name) => says.includes(name)), `${deck} ${id} "${says}" doesn't say jail`);
      if (effect.kind === "moveBack") must(String(effect.steps));
      if ("amount" in effect) must(`${words.money}${effect.amount}`);
      if (effect.kind === "repairs") [`${words.money}${effect.perHouse}`, `${words.money}${effect.perHotel}`, words.house.one, words.hotel.one].forEach(must);
    });
  }
  const small = [words.money, ...Object.values(words.house), ...Object.values(words.hotel), ...Object.values(words.jail), words.jailCard.a, words.jailCard.one, words.jailCard.many, ...Object.values(words.jailCard.full), words.jailFine, words.fine, ...Object.values(words.taxPaid), words.holiday];
  need(small.every((word) => word.trim() !== ""), "a word is empty");
  return problems;
}

/** `list` with one thing in it changed. */
const changed = (list: readonly string[], at: number, to: string): string[] => list.map((was, i) => (i === at ? to : was));

describe("a theme's words", () => {
  it.each(ALL_WORDS)("%s has 40 tile names and 32 cards that say what they do", (_name, words) => {
    expect(problemsWith(words)).toEqual([]);
  });

  it("are missed when one is missing, doubled or wrong", () => {
    const city = WORDS.city;
    const withTile = (index: number, name: string): ThemeWords => ({ ...city, tiles: changed(city.tiles, index, name) });
    const withCard = (deck: CardDeck, id: number, says: string): ThemeWords => ({
      ...city,
      decks: { ...city.decks, [deck]: { ...city.decks[deck], cards: changed(city.decks[deck].cards, id, says) } },
    });
    const bad: ThemeWords[] = [
      { ...city, tiles: city.tiles.slice(0, -1) },
      withTile(1, ""),
      withTile(1, "Clayton Row"),
      withTile(2, "Surprise"),
      withTile(5, "Night Train"), // the card still says North Station
      withCard("chest", 1, "A forgotten savings account turns up. Collect $20."),
      withCard("chance", 0, ""),
      withCard("chance", 15, "Property inspection. Pay $25 per house."),
      { ...city, hotel: { ...city.hotel, a: "" } },
      { ...city, money: "" },
      { ...city, money: "£" }, // the cards still say $
    ];
    for (const words of bad) expect(problemsWith(words)).not.toEqual([]);
  });

  it("name the tiles, decks and cards of a game", () => {
    const game = createGame({ players: [{ id: "a", name: "Ann", color: "#ef4444" }, { id: "b", name: "Bob", color: "#3b82f6" }] });
    expect(tileName(game, 5)).toBe("North Station");
    expect(tileName(game, 99)).toBe("tile 99");
    expect(tileName(game, 99, "That tile")).toBe("That tile");
    expect(deckName(game, "chest")).toBe("Treasure");
    expect(cardText(game, "chance", 12)).toBe("Parking ticket. Pay $15.");
    expect(counted(1, WORDS.city.house)).toBe("1 house");
    expect(counted(3, WORDS.city.house)).toBe("3 houses");
  });

  it("write money with the theme's sign, a comma in thousands and the minus in front", () => {
    const written = () => [0, 60, 999, 1500, 1_234_567, -40, -1250].map((amount) => formatMoney(amount, newGame(2)));
    expect(written()).toEqual(["$0", "$60", "$999", "$1,500", "$1,234,567", "−$40", "−$1,250"]);
    expect(withWords(MADE_UP, written)).toEqual(["£0", "£60", "£999", "£1,500", "£1,234,567", "−£40", "−£1,250"]);
    expect(plainMoney(-1250)).toBe("−$1,250");
  });
});

describe("a game in a theme with other words", () => {
  /** Everything the engine and the bots say in this position. */
  function saidIn(state: GameState): string[] {
    const said: string[] = [];
    const say = (playerId: string, action: GameAction) => said.push(actionRejection(state, playerId, action)?.reason ?? "");
    const [a, b] = state.players;
    for (const player of state.players) {
      for (const type of TILE_ACTION_TYPES) for (const { index } of BOARD) say(player.id, { type, tileIndex: index });
      for (const type of ["roll", "buy", "decline", "payJailFine", "useJailCard", "endTurn", "declareBankruptcy"] as const) say(player.id, { type });
      said.push(explainBotMove(state, player.id, { style: BOT_STYLES[0]!, skill: 1 }, () => 0.5).reason);
    }
    for (const { index } of BOARD) say(a!.id, { type: "offerTrade", to: b!.id, give: { ...emptySide(), tiles: [index] }, get: emptySide() });
    say(a!.id, { type: "offerTrade", to: b!.id, give: { ...emptySide(), jailCards: 3 }, get: emptySide() });
    say(a!.id, { type: "offerTrade", to: b!.id, give: { ...emptySide(), cash: 99_999 }, get: emptySide() });
    for (const amount of [1, 99_999]) say(a!.id, { type: "bid", amount });
    return said;
  }

  /** Positions a short random game may never reach: hotels, uneven houses, a mortgage, prisoners and their cards, a debt, bids, a place too dear. */
  function rarePositions(): GameState[] {
    const built = (buildings: number[]) => {
      const state = giveSet(newGame(3), "p1", [1, 3]);
      [1, 3].forEach((tile, i) => (state.properties[tile]!.buildings = buildings[i]!));
      return state;
    };
    const mortgaged = built([0, 0]);
    mortgaged.properties[1]!.mortgaged = true;
    const jailed = (cash: number, cards: CardDeck[]) => {
      const state = newGame(3);
      Object.assign(state.players[0]!, { inJail: true, position: JAIL_INDEX, cash, jailCards: cards });
      return state;
    };
    const owing = built([1, 0]);
    owing.debts = [{ from: "p1", to: "p2", amount: 90, reason: "rent" }];
    owing.players[0]!.cash = 0;
    const bidding = (highBid: number, highBidderId: string | null) => atStage(newGame(3), { type: "auction", tileIndex: 1, highBid, highBidderId });
    const tooDear = atStage(newGame(3), { type: "awaitingBuyDecision", tileIndex: 39 });
    tooDear.players[0]!.cash = 5;
    return [bidding(0, null), bidding(40, "p2"), tooDear, built([HOTEL, HOTEL]), built([HOTEL, 4]), built([2, 1]), mortgaged, jailed(1000, []), jailed(0, []), jailed(1000, ["chance"]), owing, ownEverything(newGame(3), "p1")];
  }

  it.each([
    ["a made-up theme", MADE_UP, ["Plork 1 ", "You need £50 to pay the fee", "You need £400 to buy Plork 39 and you have £5", "You owe £90", "first bid must be at least £2", "Bid at least £42: £2 more", "and can't bid £99,999", "and can't give £99,999", "igloos", "already has an iceberg", "in the fridge", "igloos go up evenly", "igloos come down evenly", "sell your igloos", "thaw fee", "sunny thaw pass", "thaw passes"]],
    ["Last Encore", LAST_ENCORE_WORDS, ["Noisy Garage", "already has a main stage", "in the Security Room", "amp stacks go up evenly", "sell your amp stacks", "security fine", "You have no all-access pass", "all-access passes"]],
    ["Crownmere", KINGDOM_WORDS, ["Goldmead Village", "already has a stronghold", "in the Dungeon", "cottages go up evenly", "sell your cottages", "You need £50 to pay the ransom", "You have no royal pardon", "royal pardons", "You owe £90"]],
  ] as const)("%s never says one of Model city's, in any reason, event or bot's line, and plays the same", (_name, words, shown) => {
    const plan = standardPlans("words", 60).find((p) => p.name.includes("colour sets"))!;
    const own = playGame(plan);
    const said = new Set<string>();
    const run = withWords(words, () => {
      for (const state of rarePositions()) for (const line of saidIn(state)) said.add(line);
      let step = 0;
      return playGame(plan, (_before, _step, after, events) => {
        for (const event of events) if (event.type === "tradeCancelled") said.add(event.reason ?? "");
        const bots = after.players.map(({ id, name }) => ({ id, name }));
        for (const { topic, slots } of momentsOf(events, after, bots)) for (const line of LINES[topic]) said.add(fill(line, slots));
        // Every tenth position: there are hundreds of moves to try in each.
        if (step++ % 10 === 0) for (const line of saidIn(after)) said.add(line);
        return [];
      });
    });

    expect(run.steps).toEqual(own.steps);
    expect(run.state).toEqual(own.state);
    expect([...said].filter((line) => cityWordsIn(line, words).length > 0)).toEqual([]);
    // The game did talk about these, so the test above looked at something.
    const all = [...said].join("\n");
    for (const word of shown) expect(all).toContain(word);
  });
});
