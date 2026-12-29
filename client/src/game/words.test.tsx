/**
 * Every word for a tile, a card, a building or jail comes from the game's theme: random games are played in a
 * made-up theme, in Last Encore and in Crownmere, and nothing the screen shows may say one of Model city's words.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BOARD, availableActions, createGame, getCurrentPlayer, isTurnActionType, wordsOf, type GameEvent, type GameState } from "@game/shared";
import { playGame, standardPlans } from "../../../shared/src/testing/gameCheck.js";
import { MADE_UP, cityWordsIn, withWords } from "../../../shared/src/testing/madeUpTheme.js";
import { KINGDOM_WORDS } from "../../../shared/src/themes/kingdom.js";
import { LAST_ENCORE_WORDS } from "../../../shared/src/themes/lastEncore.js";
import { Board } from "../board/Board.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { OfferDialog } from "../dialogs/OfferDialog.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { TradeDialog } from "../dialogs/TradeDialog.js";
import { playerBadges } from "../panels/playerSummary.js";
import { GameScreen } from "../screens/GameScreen.js";
import { ResultsScreen } from "../screens/ResultsScreen.js";
import { actionLabel, nextStep } from "./actionLabels.js";
import { awaySummary, missedLines } from "./awaySummary.js";
import { describeEvent } from "./describeEvent.js";
import type { GamePlaying } from "./gamePlaying.js";
import { addToLog, logEntry, type LogEntry } from "./log.js";

// The windows remember what had the focus; these tests have no page.
beforeAll(() => void vi.stubGlobal("document", { activeElement: null }));
afterAll(() => void vi.unstubAllGlobals());

const nothing = () => {};

/** What a player reads or hears in some HTML: its text, and the words in its labels and tips. */
function wordsOnPage(page: ReactElement): string[] {
  const html = renderToStaticMarkup(page).replace(/<(style|script)\b.*?<\/\1>/gs, "");
  const labels = [...html.matchAll(/ (?:aria-label|title|data-tip|data-label|placeholder|alt)="([^"]*)"/g)].map(([, words]) => words!);
  return [...labels, ...html.replace(/<[^>]+>/g, "\n").split("\n")].map((words) => words.trim()).filter(Boolean);
}

function playing(state: GameState, log: LogEntry[]): GamePlaying {
  const available = availableActions(state, getCurrentPlayer(state).id).filter(isTurnActionType);
  return {
    status: "playing", me: null, state, view: state, dice: [1, 2], rolling: false, tumble: null, busy: false, available, log,
    gameNumber: 1, celebrate: false, endCelebration: nothing, playAgain: nothing, error: null, seed: null, card: null, van: null,
    travel: null, effects: [], news: [], dismissNews: nothing, act: async () => {}, leaveGame: nothing,
  };
}

/** Every window and panel, in this position. */
function pages(state: GameState, log: LogEntry[], events: GameEvent[]): ReactElement[] {
  const game = playing(state, log);
  const [current, other] = [getCurrentPlayer(state), state.players.find((p) => !p.bankrupt && p.id !== getCurrentPlayer(state).id)];
  return [
    <GameScreen game={game} />,
    <Board words={wordsOf(state)} players={state.players} properties={state.properties} onTileClick={nothing} />,
    ...BOARD.map(({ index }) => <TileDetails tileIndex={index} view={state} actingPlayerId={current.id} onAct={nothing} onClose={nothing} />),
    ...events.flatMap((event) => (event.type === "drewCard" ? [<CardPopup card={{ kind: "drawn", playerId: event.playerId, deck: event.deck, cardId: event.cardId }} view={state} autoMs={1} />] : [])),
    <CardPopup card={{ kind: "tax", playerId: current.id, tileIndex: 38 }} view={state} autoMs={1} />,
    ...state.offers.map((offer) => <OfferDialog state={state} offer={offer} busy={false} onAnswer={nothing} onChange={nothing} onClose={nothing} />),
    ...(other ? [<TradeDialog state={state} fromId={current.id} initialPartnerId={other.id} busy={false} onSend={nothing} onClose={nothing} />] : []),
    ...(state.status === "finished" ? [<ResultsScreen game={game} onLookAtBoard={nothing} />] : []),
  ];
}

describe("the screen of a game in a theme with other words", () => {
  it("says the theme's word for the fine to a prisoner who can't pay it, which random games hardly reach", () => {
    withWords(KINGDOM_WORDS, () => {
      const start = createGame({ players: [{ id: "a", name: "Ann", color: "#ef4444" }, { id: "b", name: "Bob", color: "#3b82f6" }], seed: "ransom" });
      const [ann, bob] = start.players;
      const state: GameState = { ...start, currentPlayerIndex: 0, players: [{ ...ann!, inJail: true, jailTurns: 3, cash: 0 }, bob!], debts: [{ from: "a", to: "bank", amount: 50, reason: "jailFine" }] };
      expect(playerBadges(state, state.players[0]!)).toContain("In the Dungeon · ransom to pay");
      expect(nextStep(state)).toMatch(/^You stay in the Dungeon until the ransom is paid\. You owe £50/);
      expect(describeEvent({ type: "stayedInJail", playerId: "a", failedRolls: 3 }, state)?.text).toBe("Ann stays in the Dungeon until the £50 ransom is paid");
    });
  });

  it.each([
    ["a made-up theme", MADE_UP, ["Plork 1", "Buy for £", "Pass £200 · Land £300", "£200 or 10%", "+£", "paid the £50 thaw fee", "You have £", "Zorp says", "Quib says", "an igloo", "Iceberg", "in the fridge", "Go straight to the fridge", "thaw pass", "thaw fee", "in blips", "in blops", "on a snow day", "the Plork 20 pot", "passed Plork 0"]],
    ["Last Encore", LAST_ENCORE_WORDS, ["Noisy Garage", "Backstage Pass", "Merch Crate", "an amp stack", "Main stage", "in the Security Room", "Go straight to the Security Room", "all-access pass", "security fine", "for the smashed guitar", "on a day off", "the Day Off pot", "passed Opening Night"]],
    ["Crownmere", KINGDOM_WORDS, ["Goldmead Village", "Raven's Tidings", "Royal Coffer", "a cottage", "Stronghold", "in the Dungeon", "Go straight to the Dungeon", "royal pardon", "Pay £50 ransom", "paid the £50 ransom", "for the King's Tallage", "for the Crown Tithe", "on leave", "the Wayfarer's Rest pot", "passed Crown Gate"]],
  ] as const)("%s never says one of Model city's", (_name, words, shown) => {
    const said = new Set<string>();
    withWords(words, () => {
      for (const plan of standardPlans("screen words", 60).slice(0, 6)) {
        let log: LogEntry[] = [];
        let step = 0;
        const run = playGame(plan, (_before, _step, after, events) => {
          for (const event of events) {
            const entry = logEntry(event, after, log.length);
            if (entry) log = addToLog(log, entry);
          }
          said.add(nextStep(after)).add(nextStep(after, "phone"));
          for (const type of availableActions(after, getCurrentPlayer(after).id).filter(isTurnActionType)) said.add(actionLabel(type, after));
          for (const { id } of after.players) for (const line of awaySummary(missedLines([{ events, after }], id), after, id).lines) said.add(line);
          // Drawing everything takes a while: a position now and then, and the last.
          const special = events.some((event) => event.type === "drewCard" || event.type === "wentToJail" || event.type === "wentOnHoliday");
          if (step++ % 60 === 0 || (special && step % 5 === 0) || after.status === "finished") {
            for (const page of pages(after, log, events)) for (const line of wordsOnPage(page)) said.add(line);
          }
          return [];
        });
        expect(run.problems).toEqual([]);
        for (const { text } of log) said.add(text);
      }
    });

    expect([...said].filter((line) => cityWordsIn(line, words).length > 0)).toEqual([]);
    // The screens did show these, so the line above looked at something.
    const all = [...said].join("\n");
    expect(shown.filter((part) => !all.includes(part))).toEqual([]);
  }, 60_000);
});
