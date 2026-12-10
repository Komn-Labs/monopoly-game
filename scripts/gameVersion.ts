/**
 * The game's version: a hash of the rules and messages (`shared/src`, without
 * tests). The page and the server are built with it; a page whose version
 * differs from the server's is asked to reload (SPEC.md Part 2, C), since
 * every browser in a room must run the same rules. Development builds use
 * DEV_VERSION instead and are never refused.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SHARED_SRC = fileURLToPath(new URL("../shared/src", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    // The game checker and test helpers don't change how the game plays.
    if (entry.isDirectory()) return entry.name === "testing" ? [] : sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") && entry.name !== "testUtils.ts" ? [path] : [];
  });
}

/** 12 hex characters, from the rules' source files in a fixed order. */
export function gameVersion(): string {
  const hash = createHash("sha256");
  for (const file of sourceFiles(SHARED_SRC).sort()) {
    hash.update(relative(SHARED_SRC, file)).update("\0").update(readFileSync(file)).update("\0");
  }
  return hash.digest("hex").slice(0, 12);
}
