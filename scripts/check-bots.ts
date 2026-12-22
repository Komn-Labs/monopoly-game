/**
 * The bot tournament: `npm run check:bots`.
 *
 * Plays games with bots (shared/src/bots) from ordinary starts and prints how
 * they went. Two kinds:
 *   - four-bot games, one of each style (careful, steady, bold, trader) in a
 *     random order with a random skill, so each style's fair share of wins is
 *     25 %;
 *   - one bot against three of the game checker's "play to win" players
 *     (a fair share is 25 %).
 * The rules change from game to game: standard, house rules, no auctions.
 *
 * It fails (exit 1) if a game ends without a winner, a bot is stuck or makes a
 * move the engine refuses, a bot's plan falls back, a bot breaks one of the
 * brain's promises (bankruptcy only when nothing is left, the cheaper tax,
 * never spending so that it couldn't pay the rent it could land on next), a
 * decision takes over 20 ms, or a style wins under 15 % or over 35 % of the
 * four-bot games.
 *
 * Against the checker's players (who trade with each other at random, which is
 * how they complete most colour sets) a bot must win at least 40 % of the
 * games (a fair share is 25 %): it fails below that. The same games with
 * their trading off are reported, as a like-for-like game.
 *
 * Options:
 *   --games <n>    four-bot games (default 200)
 *   --versus <n>   games of one bot against three of the checker's players (default 200)
 *   --seed <text>  changes every game (default "bots")
 *   --check        also check every action with the game checker's checks (slower)
 *   --verbose      a line for every game
 */
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { BOT_STYLES, MAX_SKILL, MIN_SKILL, type BotPersonality, type BotStyle } from "../shared/src/bots/personality.js";
import type { GameSettings } from "../shared/src/config.js";
import { nextRandom, seedRng } from "../shared/src/rng.js";
import { playBotGame, type BotGamePlan, type BotGameResult } from "../shared/src/testing/botGames.js";

const { values: options } = parseArgs({
  options: {
    games: { type: "string", default: "200" },
    versus: { type: "string", default: "200" },
    seed: { type: "string", default: "bots" },
    check: { type: "boolean", default: false },
    verbose: { type: "boolean", default: false },
  },
});

/** The limits the issue (#160) sets. */
const SLOWEST_ALLOWED_MS = 20;
const STYLE_SHARE = { least: 0.15, most: 0.35 };
/** The least a bot must win against three of the checker's players, who trade with each other (12.2). */
const VERSUS_GOAL = 0.4;

const RULES: { name: string; settings?: Partial<GameSettings> }[] = [
  { name: "standard" },
  { name: "house rules", settings: { holidayPot: true, collectRentInJail: false, doubleRentOnFullSet: false } },
  { name: "no auctions", settings: { auctions: false } },
];

const seedRandom = (seed: string) => {
  const holder = { rng: seedRng(seed) };
  return () => nextRandom(holder);
};
const skillFrom = (random: () => number) => MIN_SKILL + random() * (MAX_SKILL - MIN_SKILL);

function fourBotPlans(count: number, seed: string): BotGamePlan[] {
  return Array.from({ length: count }, (_, i) => {
    const random = seedRandom(`${seed}/four/${i}`);
    // One of each style, in a random order.
    const styles = [...BOT_STYLES];
    for (let j = styles.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [styles[j], styles[k]] = [styles[k]!, styles[j]!];
    }
    const bots: Record<string, BotPersonality> = {};
    styles.forEach((style, j) => (bots[`p${j + 1}`] = { style, skill: skillFrom(random) }));
    const rules = RULES[i % RULES.length]!;
    const name = `four bots ${i + 1} · ${rules.name}`;
    return { name, seed: `${seed}/${name}`, players: 4, bots, settings: rules.settings };
  });
}

function versusPlans(count: number, seed: string): BotGamePlan[] {
  return Array.from({ length: count }, (_, i) => {
    const random = seedRandom(`${seed}/versus/${i}`);
    const style = BOT_STYLES[i % BOT_STYLES.length]!;
    // The bot's seat goes round too, so going first is no help on average.
    const seat = `p${1 + (Math.floor(i / BOT_STYLES.length) % 4)}`;
    const rules = RULES[i % RULES.length]!;
    const name = `${style} bot in seat ${seat} vs 3 players ${i + 1} · ${rules.name}`;
    return { name, seed: `${seed}/${name}`, players: 4, bots: { [seat]: { style, skill: skillFrom(random) } }, settings: rules.settings };
  });
}

const percent = (n: number, of: number) => (of === 0 ? "–" : `${((100 * n) / of).toFixed(1)} %`);
const pad = (text: string | number, width: number) => String(text).padEnd(width);
const padLeft = (text: string | number, width: number) => String(text).padStart(width);

interface Summary {
  results: BotGameResult[];
  problems: string[];
  slowest: { ms: number; what: string; game: string };
  decisions: number;
}

function play(plans: BotGamePlan[], label: string, playersTrade = true): Summary {
  const summary: Summary = { results: [], problems: [], slowest: { ms: 0, what: "", game: "" }, decisions: 0 };
  const started = performance.now();
  plans.forEach((plan, i) => {
    const result = playBotGame(plan, { clock: () => performance.now(), check: options.check, playersTrade });
    summary.results.push(result);
    summary.decisions += result.botDecisions;
    if (result.slowestMs > summary.slowest.ms) summary.slowest = { ms: result.slowestMs, what: result.slowestWhat, game: plan.name };
    const repeat = `repeat: npx tsx scripts/check-bots.ts --seed "${options.seed}"`;
    for (const problem of result.problems) summary.problems.push(`${plan.name}: ${problem} (${repeat})`);
    for (const fallback of result.fallbacks) summary.problems.push(`${plan.name}: a bot's plan fell back: ${fallback}`);
    if (options.verbose) {
      const winner = result.winnerId ? `${result.winnerId}${plan.bots[result.winnerId] ? ` (${plan.bots[result.winnerId]!.style})` : ""}` : "none";
      console.log(`  ${pad(plan.name, 58)} winner ${pad(winner, 16)} ${padLeft(result.turns, 4)} turns, ended by ${result.endedBy}`);
    } else if ((i + 1) % 25 === 0) {
      process.stdout.write(`  ${label}: ${i + 1} of ${plans.length} games played…\r`);
    }
  });
  process.stdout.write(" ".repeat(70) + "\r");
  console.log(`  ${label}: ${plans.length} games in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  return summary;
}

function lengths(results: BotGameResult[]): string {
  const turns = results.map((r) => r.turns).sort((a, b) => a - b);
  if (turns.length === 0) return "–";
  const median = turns[Math.floor(turns.length / 2)]!;
  const average = Math.round(turns.reduce((s, t) => s + t, 0) / turns.length);
  return `median ${median}, average ${average}, shortest ${turns[0]}, longest ${turns.at(-1)} turns`;
}

function main(): void {
  const failures: string[] = [];
  console.log(`Bot tournament (seed "${options.seed}"${options.check ? ", every action checked" : ""})\n`);

  // ---- Four bots, one of each style ----
  const four = play(fourBotPlans(Number(options.games), options.seed), "four-bot games");
  const winsByStyle = new Map<BotStyle, number>(BOT_STYLES.map((s) => [s, 0]));
  for (const result of four.results) {
    const style = result.winnerId ? result.plan.bots[result.winnerId]?.style : undefined;
    if (style) winsByStyle.set(style, winsByStyle.get(style)! + 1);
  }
  const fourGames = four.results.length;
  const byTurnLimit = four.results.filter((r) => r.endedBy === "turnLimit").length;
  console.log(`\n  Wins by style (fair share 25 %, allowed ${STYLE_SHARE.least * 100}–${STYLE_SHARE.most * 100} %):`);
  for (const style of BOT_STYLES) {
    const wins = winsByStyle.get(style)!;
    const share = fourGames > 0 ? wins / fourGames : 0;
    const ok = share >= STYLE_SHARE.least && share <= STYLE_SHARE.most;
    console.log(`    ${ok ? "✓" : "✗"} ${pad(style, 8)} ${padLeft(wins, 4)} wins  ${padLeft(percent(wins, fourGames), 7)}`);
    if (!ok && fourGames > 0) failures.push(`The ${style} style won ${percent(wins, fourGames)} of the four-bot games, outside ${STYLE_SHARE.least * 100}–${STYLE_SHARE.most * 100} %`);
  }
  console.log(`  Game length: ${lengths(four.results)}`);
  console.log(`  Ended by the last player left: ${fourGames - byTurnLimit}, by the turn limit (richest wins): ${byTurnLimit}`);

  // Trading: offers sent and accepted, by style.
  console.log("\n  Trading, by style (four-bot games; offers a bot sent, and how many the other side accepted):");
  for (const style of BOT_STYLES) {
    let sent = 0;
    let accepted = 0;
    for (const result of four.results) {
      for (const [id, bot] of result.byBot) {
        if (result.plan.bots[id]!.style !== style) continue;
        sent += bot.offersSent;
        accepted += bot.offersAccepted;
      }
    }
    console.log(`    ${pad(style, 8)} ${padLeft((sent / Math.max(1, fourGames)).toFixed(1), 5)} sent a game, ${padLeft(percent(accepted, sent), 7)} accepted`);
  }

  // How each style plays: what it did with the choices it had, and its mistakes by skill.
  console.log("\n  How each style plays (four-bot games):");
  console.log(`    ${pad("", 8)} ${padLeft("buys", 7)} ${padLeft("houses", 7)} ${padLeft("bids", 6)} ${padLeft("jail: pays", 11)} ${padLeft("mortgages", 10)} ${padLeft("bankrupt", 9)}`);
  const mistakesBySkill = new Map<string, { mistakes: number; chances: number }>();
  for (const style of BOT_STYLES) {
    const moves = new Map<string, number>();
    for (const result of four.results) {
      for (const [id, bot] of result.byBot) {
        const personality = result.plan.bots[id]!;
        if (personality.style !== style) continue;
        for (const [kind, n] of bot.moves) moves.set(kind, (moves.get(kind) ?? 0) + n);
        const band = personality.skill < 0.7 ? "0.6–0.7" : personality.skill < 0.8 ? "0.7–0.8" : personality.skill < 0.9 ? "0.8–0.9" : "0.9–1.0";
        const total = mistakesBySkill.get(band) ?? { mistakes: 0, chances: 0 };
        mistakesBySkill.set(band, { mistakes: total.mistakes + bot.mistakes, chances: total.chances + bot.chances });
      }
    }
    const n = (kind: string) => moves.get(kind) ?? 0;
    const buys = percent(n("buy"), n("buy") + n("decline"));
    const leaves = n("payJailFine") + n("useJailCard");
    const jail = percent(leaves, leaves + n("rollInJail"));
    const perGame = (kind: string) => (n(kind) / Math.max(1, fourGames)).toFixed(1);
    console.log(`    ${pad(style, 8)} ${padLeft(buys, 7)} ${padLeft(perGame("build"), 7)} ${padLeft(perGame("bid"), 6)} ${padLeft(jail, 11)} ${padLeft(perGame("mortgage"), 10)} ${padLeft(n("declareBankruptcy"), 9)}`);
  }
  console.log("    (buys: of the tiles it could buy; houses, bids, mortgages: a game; jail: of its turns in jail, it paid or used a card)");
  console.log("  Small mistakes, by skill (meant to run from about 8 % at 0.6 to 2 % at 1.0 of the choices where one can happen):");
  for (const band of ["0.6–0.7", "0.7–0.8", "0.8–0.9", "0.9–1.0"]) {
    const total = mistakesBySkill.get(band);
    if (total) console.log(`    skill ${band}: ${percent(total.mistakes, total.chances)} of ${total.chances.toLocaleString("en-US")} choices`);
  }

  // ---- One bot against three of the checker's players: at least 40 % with trading on ----
  const versusRuns: { label: string; summary: Summary }[] = [];
  for (const [label, playersTrade] of [["they trade with each other", true], ["nobody trades (like for like)", false]] as const) {
    const summary = play(versusPlans(Number(options.versus), options.seed), `one bot vs three players, ${label}`, playersTrade);
    versusRuns.push({ label, summary });
    const games = summary.results.length;
    const wins = summary.results.filter((r) => r.winnerId && r.plan.bots[r.winnerId]).length;
    console.log(`\n  One bot against three "play to win" players, ${label} (fair share 25 %):`);
    const ok = !playersTrade || games === 0 || wins / games >= VERSUS_GOAL;
    console.log(`    ${playersTrade ? (ok ? "✓" : "✗") + " " : ""}the bot won ${wins} of ${games}: ${percent(wins, games)}`);
    if (!ok) failures.push(`A bot won only ${percent(wins, games)} of the games against three "play to win" players who trade, under ${VERSUS_GOAL * 100} %`);
    let sent = 0;
    let accepted = 0;
    for (const r of summary.results) for (const bot of r.byBot.values()) { sent += bot.offersSent; accepted += bot.offersAccepted; }
    console.log(`        offers sent ${(sent / Math.max(1, games)).toFixed(1)} a game, ${percent(accepted, sent)} accepted`);
    for (const style of BOT_STYLES) {
      const own = summary.results.filter((r) => Object.values(r.plan.bots)[0]?.style === style);
      const ownWins = own.filter((r) => r.winnerId && r.plan.bots[r.winnerId]).length;
      console.log(`        ${pad(style, 8)} ${padLeft(ownWins, 3)} of ${padLeft(own.length, 3)}  ${percent(ownWins, own.length)}`);
    }
    console.log(`  Game length: ${lengths(summary.results)}`);
  }
  const versus = { ...versusRuns[0]!.summary };
  const versusLikeForLike = versusRuns[1]!.summary;

  // ---- Speed and soundness ----
  const all = [four, versus, versusLikeForLike];
  const slowest = all.map((s) => s.slowest).sort((a, b) => b.ms - a.ms)[0]!;
  const decisions = all.reduce((n, s) => n + s.decisions, 0);
  console.log(`\n  Decisions: ${decisions.toLocaleString("en-US")}; the slowest took ${slowest.ms.toFixed(2)} ms (allowed ${SLOWEST_ALLOWED_MS} ms)`);
  if (slowest.what) console.log(`    ${slowest.game}: ${slowest.what}`);
  if (slowest.ms > SLOWEST_ALLOWED_MS) failures.push(`A decision took ${slowest.ms.toFixed(1)} ms (${slowest.what}), over ${SLOWEST_ALLOWED_MS} ms`);
  const moves = new Map<string, number>();
  for (const s of all) for (const r of s.results) for (const [type, n] of r.botMoves) moves.set(type, (moves.get(type) ?? 0) + n);
  console.log(`  Bot moves: ${[...moves].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n.toLocaleString("en-US")}`).join(", ")}`);

  failures.push(...all.flatMap((s) => s.problems));
  if (failures.length > 0) {
    console.log(`\nBot check: FAILED (${failures.length})`);
    for (const failure of failures.slice(0, 20)) console.log(`  ✗ ${failure}`);
    if (failures.length > 20) console.log(`  … and ${failures.length - 20} more`);
    process.exit(1);
  }
  console.log("\nBot check: all passed");
}

main();
