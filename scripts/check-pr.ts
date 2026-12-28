/**
 * The pull request check: `npm run check:pr`.
 *
 * Runs every check a pull request must pass, one after the other, and prints
 * what passed and what failed, so one run tells you everything:
 *
 *   1. project rules          the rules in CLAUDE.md a search can catch
 *   2. typecheck              all packages and scripts
 *   3. tests                  engine, screen and server
 *   4. build                  the server and the page
 *   5. game check             many short random games, every action checked
 *   6. full games             whole games, from the start to a winner
 *   7. bot games              the bot tournament (check:bots): bots play whole
 *                             games and keep their promises
 *   8. download size          what a phone downloads, against its budget
 *   9. app and notifications  installs, plays with no internet; real notices
 *  10. browser check          a real game on the real page in headless Chrome:
 *                             on a computer, on a phone at four sizes, on a
 *                             tablet both ways, and with bots; phones and
 *                             tablets also join and play online
 *  11. worker, online         the server in Cloudflare's runtime; several
 *                             browsers in one room show the same game
 *
 * CI runs the same checks on every pull request; run this before opening one.
 * It takes about 20 minutes. `--quick` plays fewer full games and a shorter
 * browser game: fine while working, not before merging.
 */
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    quick: { type: "boolean", default: false },
    only: { type: "string" },
  },
});

interface Check {
  name: string;
  command: string[];
}

const quick = options.quick;
const checks: Check[] = [
  { name: "Project rules", command: ["npm", "run", "-s", "check:rules"] },
  { name: "Typecheck", command: ["npm", "run", "-s", "typecheck"] },
  { name: "Tests", command: ["npm", "test", "--silent"] },
  { name: "Build", command: ["npm", "run", "-s", "build"] },
  { name: "Game check (short random games)", command: ["npm", "run", "-s", "check:games"] },
  { name: "Full games to a winner", command: ["npm", "run", "-s", "check:games", "--", "--full", quick ? "20" : "100"] },
  { name: "Bot games (check:bots)", command: ["npm", "run", "-s", "check:bots", ...(quick ? ["--", "--games", "60", "--versus", "20"] : [])] },
  { name: "Download size (what a phone fetches)", command: ["npm", "run", "-s", "check:size"] },
  { name: "App check (installable, no internet, new versions)", command: ["npm", "run", "-s", "check:app"] },
  { name: "Notifications check (real ones, through Google)", command: ["npm", "run", "-s", "check:notify"] },
  { name: "Browser check (a real game on the page)", command: ["npm", "run", "-s", "check:browser", "--", "--seconds", quick ? "30" : "90"] },
  { name: "Browser check on a phone", command: ["npm", "run", "-s", "check:browser", "--", "--phone", "--seconds", quick ? "20" : "60"] },
  { name: "Browser check on a tablet", command: ["npm", "run", "-s", "check:browser", "--", "--tablet", "--seconds", quick ? "20" : "50"] },
  { name: "Browser check with bots", command: ["npm", "run", "-s", "check:browser", "--", "--bots", "--seconds", quick ? "30" : "75"] },
  { name: "Browser check with bots on a phone", command: ["npm", "run", "-s", "check:browser", "--", "--bots", "--phone", "--seconds", quick ? "30" : "60"] },
  { name: "Browser check of the admin page", command: ["npm", "run", "-s", "check:browser", "--", "--admin", "--seconds", "20"] },
  { name: "Worker check (the built server in Cloudflare's runtime)", command: ["npm", "run", "-s", "check:worker"] },
  { name: "Online check (two browsers, bots, the host leaves)", command: ["npm", "run", "-s", "check:online", "--", "--seconds", quick ? "15" : "40"] },
];

function run(check: Check): Promise<{ ok: boolean; seconds: number; output: string }> {
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(check.command[0]!, check.command.slice(1), { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => done({ ok: false, seconds: 0, output: String(error) }));
    child.on("exit", (code) => done({ ok: code === 0, seconds: Math.round((Date.now() - started) / 1000), output }));
  });
}

const selected = checks.filter((check) => !options.only || check.name.toLowerCase().includes(options.only.toLowerCase()));
if (selected.length === 0) {
  console.error(`No check matches --only "${options.only}"`);
  process.exit(2);
}

console.log(`Checking this pull request${quick ? " (quick)" : ""}: ${selected.length} checks\n`);
const results: Array<{ check: Check; ok: boolean; seconds: number; output: string }> = [];
for (const check of selected) {
  if (process.stdout.isTTY) process.stdout.write(`  … ${check.name}`);
  const result = await run(check);
  results.push({ check, ...result });
  process.stdout.write(`${process.stdout.isTTY ? "\r" : ""}  ${result.ok ? "✓" : "✗"} ${check.name.padEnd(42)} ${result.seconds} s\n`);
}

const failed = results.filter((result) => !result.ok);
for (const result of failed) {
  console.log(`\n── ${result.check.name} ──`);
  console.log(result.output.split("\n").slice(-40).join("\n"));
  console.log(`Again: ${result.check.command.join(" ")}`);
}
if (failed.length > 0) {
  console.log(`\nPull request check: FAILED (${failed.map((result) => result.check.name).join(", ")})`);
  process.exit(1);
}
console.log(`\nPull request check: all ${results.length} passed${quick ? " (quick: run without --quick before merging)" : ""}`);
