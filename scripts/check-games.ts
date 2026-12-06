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
 * Options:
 *   --seed <text>   different dice and choices (default "check")
 *   --rounds <n>    play the standard games n times, each with its own seed (default 1)
 *   --turns <n>     turns per game (default 400)
 *   --only <text>   only games whose name contains this, e.g. --only "colour sets"
 *   --verbose       list every feature with how often it happened
 */
import { parseArgs } from "node:util";
import { applyEventToView, viewDifferences } from "../client/src/game/eventQueue.js";
import {
  FEATURES,
  NOT_YET_POSSIBLE,
  missingFeatures,
  playGame,
  replayGame,
  standardPlans,
  type ExtraCheck,
  type GameRun,
} from "../shared/src/testing/gameCheck.js";
import { BOARD } from "../shared/src/index.js";

const { values: options } = parseArgs({
  options: {
    seed: { type: "string", default: "check" },
    rounds: { type: "string", default: "1" },
    turns: { type: "string", default: "400" },
    only: { type: "string" },
    verbose: { type: "boolean", default: false },
  },
});
const rounds = Number(options.rounds);
const turns = Number(options.turns);
if (!(rounds >= 1 && turns >= 1)) {
  console.error("--rounds and --turns must be at least 1");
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
  for (const plan of standardPlans(seed, turns)) {
    if (options.only && !plan.name.includes(options.only)) continue;
    runs.push(playGame(plan, screenPlayback));
  }
}
if (runs.length === 0) {
  console.error(`No game matches --only "${options.only}"`);
  process.exit(2);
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
const missing = failedRuns.length > 0 ? [] : missingFeatures(runs);

console.log(
  `Game check: ${runs.length} games, ${count(total((r) => r.steps.length))} actions, ` +
    `${count(total((r) => Math.min(r.state.turn.number - 1, r.plan.turns)))} turns (${seconds} s)\n`,
);

for (const run of runs) {
  const mark = run.problems.length > 0 ? "✗" : "✓";
  const turnsPlayed = Math.min(run.state.turn.number - 1, run.plan.turns);
  console.log(`  ${mark} ${run.plan.name.padEnd(38)} ${String(turnsPlayed).padStart(4)} turns ${String(run.steps.length).padStart(6)} actions`);
}

const problems: string[] = [];
const seen = new Map<string, number>();
for (const run of runs) for (const [key, n] of run.seen) seen.set(key, (seen.get(key) ?? 0) + n);
const featureCount = [...FEATURES.keys()].filter((key) => seen.has(key)).length;
console.log(`\nFeatures: ${featureCount} of ${FEATURES.size} happened`);
for (const [key, description] of FEATURES) {
  const n = seen.get(key) ?? 0;
  const later = NOT_YET_POSSIBLE.get(key);
  if (later && n === 0) console.log(`  · ${description} (${key}): not possible yet, ${later}`);
  else if (options.verbose) console.log(`  ${n > 0 ? "✓" : "✗"} ${description.padEnd(44)} ${String(n).padStart(7)}  (${key})`);
}
for (const [key, later] of NOT_YET_POSSIBLE) {
  if (seen.has(key)) problems.push(`${key} happened, so it is possible now: remove it from NOT_YET_POSSIBLE (${later})`);
}

for (const run of failedRuns) {
  for (const problem of run.problems) {
    const step = problem.step;
    const what = step
      ? `${step.playerId} ${step.action.type}${"tileIndex" in step.action ? ` ${BOARD[step.action.tileIndex]?.name}` : ""}`
      : "before acting";
    problems.push(
      `${run.plan.name}, action ${problem.actionNumber} (turn ${problem.turn}, ${what}):\n      ${problem.message}\n` +
        `      Again: npm run check:games -- --seed "${options.seed}" --only "${run.plan.name}"${rounds > 1 ? ` --rounds ${rounds}` : ""}`,
    );
  }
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
