/**
 * Puts the game's files for the phone apps into the website, as
 * `client/dist/app/game.zip`: the app fetches them when the rules change
 * (client/src/nativeApp/update.ts, docs/ANDROID.md, docs/IOS.md). `npm run build` runs it, so
 * they go live with the server they belong to.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { zipSync, type Zippable } from "fflate";

const client = resolve(import.meta.dirname, "../client");
const built = join(client, "dist-app");
/** Cloudflare refuses a larger file, and with it the whole deploy. */
const LARGEST = 25 * 1024 * 1024;

const files: Zippable = {};
for (const entry of readdirSync(built, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || entry.name === "_headers") continue;
  const path = join(entry.parentPath, entry.name);
  files[path.slice(built.length + 1).replaceAll("\\", "/")] = readFileSync(path);
}
if (!files["index.html"]) throw new Error("client/dist-app has no index.html: build the app first");
const zip = zipSync(files, { level: 6 });
if (zip.length > LARGEST) throw new Error(`game.zip is ${zip.length} bytes, and Cloudflare takes ${LARGEST} at most`);
mkdirSync(join(client, "dist", "app"), { recursive: true });
writeFileSync(join(client, "dist", "app", "game.zip"), zip);
console.log(`client/dist/app/game.zip: ${Object.keys(files).length} files, ${(zip.length / 1024 / 1024).toFixed(1)} MB`);
