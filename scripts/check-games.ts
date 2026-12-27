/**
 * The game checker: `npm run check:games`.
 *
 * Plays whole random games through the real engine (every player count, both
 * rule sets, games that start with colour sets) and checks every action: money,
 * the state's rules, what each event claims, that nobody is stuck, that the
 * screen's playback reaches the engine's state, and that a game replays exactly
 * from its seed. Then checks every feature happened at least once.
 * Exits with 1 if anything is wrong. The pre-commit hook and CI run it.
 *
 * With `--full <n>` (`npm run check:full` plays 100) it plays n full games
 * instead, each from an ordinary start until someone wins, with the same checks
 * on every action. A game without a winner is a problem. A fifth as many full
 * games are played by bots (the brain, bots/), against the checker's players,
 * with every bot move checked too. It takes some minutes, so the pre-commit hook and CI don't run it.
 *
 * Options:
 *   --seed <text>   different dice and choices (default "check")
 *   --rounds <n>    play the standard games n times, each with its own seed (default 1)
 *   --turns <n>     turns per game (default 400; for full games, the most allowed)
 *   --full <n>      play n full games to a winner instead of the standard games
 *   --only <text>   only games whose name contains this, e.g. --only "colour sets"
 *   --verbose       list every feature with how often it happened
 */
import { parseArgs } from "node:util";
import { applyEventToView, viewDifferences } from "../client/src/game/eventQueue.js";
import {
  FEATURES,
  NOT_YET_POSSIBLE,
  fullGamePlans,
  missingFeatures,
  playGame,
  replayGame,
  standardPlans,
  type ExtraCheck,
  type GameRun,
} from "../shared/src/testing/gameCheck.js";
import { plainTileName } from "../shared/src/index.js";
import { fullBotGamePlans, playBotGame, type BotGameResult } from "../shared/src/testing/botGames.js";

const { values: options } = parseArgs({
  options: {
    seed: { type: "string", default: "check" },
    rounds: { type: "string", default: "1" },
    turns: { type: "string" },
    full: { type: "string" },
    only: { type: "string" },
    verbose: { type: "boolean", default: false },
  },
});
const rounds = Number(options.rounds);
const turns = options.turns === undefined ? undefined : Number(options.turns);
const full = options.full === undefined ? undefined : Number(options.full);
if (!(rounds >= 1 && (turns ?? 1) >= 1 && (full ?? 1) >= 1)) {
  console.error("--rounds, --turns and --full must be at least 1");
  process.exit(2);
}

/** The screen plays events back one by one: it must end on the engine's state. */
const screenPlayback: ExtraCheck = (before, _step, after, events) =>
  viewDifferences(events.reduce(applyEventToView, before), after).map(
    (difference) => `Screen playback differs from the engine: ${difference}`,
  );

const started = performance.now();
const runs: GameRun[] = [];
for (let round = 1; round <= rounds; round++) {
  const seed = rounds === 1 ? options.seed : `${options.seed}-${round}`;
  for (const plan of full ? fullGamePlans(seed, full, turns) : standardPlans(seed, turns)) {
    if (options.only && !plan.name.includes(options.only)) continue;
    runs.push(playGame(plan, screenPlayback));
  }
}
if (runs.length === 0) {
  console.error(`No game matches --only "${options.only}"`);
  process.exit(2);
}

// Full games with bots: the brain plays, against the checker's players, and every action is checked.
const botGames: BotGameResult[] = [];
if (full && !options.only) {
  const botPlans = fullBotGamePlans(options.seed, Math.max(1, Math.round(full / 5)));
  for (const plan of botPlans) botGames.push(playBotGame(plan, { check: true, maxActions: 60_000 }));
}

// Replaying a game's actions from its seed must give exactly the same state.
const replayProblems: string[] = [];
for (const run of runs.slice(0, 3)) {
  if (run.problems.length > 0) continue;
  if (JSON.stringify(replayGame(run.plan, run.steps)) !== JSON.stringify(run.state)) {
    replayProblems.push(`${run.plan.name} (seed "${run.plan.seed}") didn't replay to the same state`);
  }
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
const total = (pick: (run: GameRun) => number) => runs.reduce((sum, run) => sum + pick(run), 0);
const count = (n: number) => n.toLocaleString("en-US");
const failedRuns = runs.filter((run) => run.problems.length > 0);
// Full games are there to reach a winner; only the standard games must show every feature.
const missing = full || failedRuns.length > 0 ? [] : missingFeatures(runs);

console.log(
  `Game check: ${runs.length} games, ${count(total((r) => r.steps.length))} actions, ` +
    `${count(total((r) => Math.min(r.state.turn.number - 1, r.plan.turns)))} turns (${seconds} s)`,
);

const turnsPlayed = (run: GameRun) => Math.min(run.state.turn.number - 1, run.plan.turns);
const problems: string[] = [];
const seen = new Map<string, number>();
for (const run of runs) for (const [key, n] of run.seen) seen.set(key, (seen.get(key) ?? 0) + n);
const won = runs.filter((run) => run.state.status === "finished");

/** Winners of the full games: how long they took, and which seat won. */
function reportFullGames(): void {
  console.log("  Players  games  won  turns (middle, longest)  wins by seat");
  for (const players of [...new Set(runs.map((run) => run.plan.players))].sort()) {
    const games = runs.filter((run) => run.plan.players === players);
    const finished = games.filter((run) => run.state.status === "finished");
    const lengths = finished.map(turnsPlayed).sort((a, b) => a - b);
    const seats = Array.from({ length: players }, (_, i) => finished.filter((run) => run.state.winnerId === `p${i + 1}`).length);
    console.log(
      `  ${String(players).padStart(7)} ${String(games.length).padStart(6)} ${String(finished.length).padStart(4)}` +
        `  ${String(lengths[Math.floor(lengths.length / 2)] ?? "–").padStart(8)}, ${String(lengths.at(-1) ?? "–").padStart(7)}       ${seats.join(" / ")}`,
    );
  }
  console.log(
    `\nBankruptcies: ${count(seen.get("wentBankrupt:toPlayer") ?? 0)} to a player, ` +
      `${count(seen.get("wentBankrupt:toBank") ?? 0)} to the bank (${count(seen.get("wentBankrupt:withoutDebt") ?? 0)} while owing nothing)`,
  );
}

/** The full games played by bots: how they ended, and how many were won by a bot. */
function reportBotGames(): void {
  const byBots = botGames.filter((game) => game.winnerId && game.plan.bots[game.winnerId]).length;
  const ended = botGames.filter((game) => game.problems.length === 0 && game.state.status === "finished");
  const onlyBots = ended.filter((game) => game.state.players.filter((p) => !p.bankrupt).every((p) => p.bot)).length;
  console.log(
    `\nBot games: ${botGames.length} full games with bots against the checker's players, ${count(botGames.reduce((n, g) => n + g.actions, 0))} actions, every one checked: ` +
      `${ended.length} ended with a winner (${byBots} won by a bot, ${onlyBots} ended when only bots were left)`,
  );
}

function reportStandardGames(): void {
  for (const run of runs) {
    const mark = run.problems.length > 0 ? "✗" : "✓";
    console.log(`  ${mark} ${run.plan.name.padEnd(38)} ${String(turnsPlayed(run)).padStart(4)} turns ${String(run.steps.length).padStart(6)} actions`);
  }
  const featureCount = [...FEATURES.keys()].filter((key) => seen.has(key)).length;
  console.log(`\nFeatures: ${featureCount} of ${FEATURES.size} happened`);
  for (const [key, description] of FEATURES) {
    const n = seen.get(key) ?? 0;
    const later = NOT_YET_POSSIBLE.get(key);
    if (later && n === 0) console.log(`  · ${description} (${key}): not possible yet, ${later}`);
    else if (options.verbose) console.log(`  ${n > 0 ? "✓" : "✗"} ${description.padEnd(44)} ${String(n).padStart(7)}  (${key})`);
  }
}

// Games that ended at the turn limit have more than one player still in.
const atLimit = won.filter((run) => run.state.players.filter((p) => !p.bankrupt).length > 1);
console.log(`Winners: ${won.length} of ${runs.length} games ended with one${atLimit.length > 0 ? ` (${atLimit.length} at the turn limit)` : ""}\n`);
if (full) reportFullGames();
else reportStandardGames();
if (botGames.length > 0) reportBotGames();
for (const [key, later] of NOT_YET_POSSIBLE) {
  if (seen.has(key)) problems.push(`${key} happened, so it is possible now: remove it from NOT_YET_POSSIBLE (${later})`);
}

for (const run of failedRuns) {
  for (const problem of run.problems) {
    const step = problem.step;
    const what = step
      ? `${step.playerId} ${step.action.type}${"tileIndex" in step.action ? ` ${plainTileName(step.action.tileIndex)}` : ""}`
      : "before acting";
    problems.push(
      `${run.plan.name}, action ${problem.actionNumber} (turn ${problem.turn}, ${what}):\n      ${problem.message}\n` +
        `      Again: npm run check:games -- --seed "${options.seed}" --only "${run.plan.name}"${rounds > 1 ? ` --rounds ${rounds}` : ""}` +
        `${full ? ` --full ${full}` : ""}${turns ? ` --turns ${turns}` : ""}`,
    );
  }
}
for (const game of botGames) {
  for (const problem of game.problems) problems.push(`${game.plan.name}: ${problem}`);
  for (const fallback of game.fallbacks) problems.push(`${game.plan.name}: a bot's plan fell back: ${fallback}`);
  if (game.problems.length === 0 && game.state.status !== "finished") problems.push(`${game.plan.name}: no winner`);
}
for (const key of missing) problems.push(`Never happened: ${FEATURES.get(key)} (${key}). Play more turns or add a game that reaches it.`);
problems.push(...replayProblems);

if (problems.length > 0) {
  console.log(`\nProblems (${problems.length}):`);
  for (const problem of problems) console.log(`  ✗ ${problem}`);
  console.log("\nGame check: FAILED");
  process.exit(1);
}
console.log("\nGame check: all passed");
