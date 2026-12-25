/** The Android project can't import from the page, so its copies of these are checked here. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_NAME } from "../name.js";

const file = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const { appId, appName } = JSON.parse(file("client/capacitor.config.json")) as { appId: string; appName: string };

describe("the Android project", () => {
  it("has the game's name", () => {
    expect(appName).toBe(GAME_NAME);
    expect(file("client/android/app/src/main/res/values/strings.xml")).toContain(`<string name="app_name">${GAME_NAME}</string>`);
  });

  it("has one ID, also where it is sent to Google Play", () => {
    expect(file("client/android/app/build.gradle")).toContain(`applicationId "${appId}"`);
    expect(file(".github/workflows/android-release.yml")).toContain(`packageName: ${appId}\n`);
  });
});
