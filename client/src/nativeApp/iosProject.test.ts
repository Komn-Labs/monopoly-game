/** The iPhone project can't import from the page, so its copies of these are checked here. */
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MIN_PLAYERS } from "@game/shared";
import { describe, expect, it } from "vitest";
import { GAME_NAME } from "../name.js";

const file = (path: string): string => readFileSync(new URL(`../../../client/${path}`, import.meta.url), "utf8");
const { appId } = JSON.parse(file("capacitor.config.json")) as { appId: string };
const plist = file("ios/App/App/Info.plist");
const project = file("ios/App/App.xcodeproj/project.pbxproj");

/** The text after a key of Info.plist. */
const textOf = (key: string): string | undefined => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];

describe("the iPhone project", () => {
  it("has the game's name and the same ID as the Android app", () => {
    expect(textOf("CFBundleDisplayName")).toBe(GAME_NAME);
    const ids = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((match) => match[1]);
    expect(new Set(ids)).toEqual(new Set([appId, `${appId}.uitests`]));
  });

  it("says why it wants the microphone: iOS closes an app that asks without a reason", () => {
    expect(textOf("NSMicrophoneUsageDescription")).toMatch(/voice messages and live chat/);
  });

  it("may only talk to the server over https", () => {
    expect(plist).not.toContain("NSAppTransportSecurity");
  });

  it("is played with words that are on the pages: the test on the simulator runs only when the app itself changes", () => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const pages = globSync("**/*.{ts,tsx}", { cwd: root })
      .filter((path) => !/\.test\.tsx?$|^admin/.test(path))
      .map((path) => file(`src/${path}`).replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replaceAll("${MIN_PLAYERS}", String(MIN_PLAYERS)))
      .join("\n");
    const played = file("ios/App/AppUITests/AppUITests.swift");
    const pressed = [/(?:find|shows)\("([^"]+)"/g, /webViews\.\w+\["([^"]+)"\]/g].flatMap((pattern) => [...played.matchAll(pattern)].map((match) => match[1]!));
    expect(pressed.length).toBeGreaterThan(10);
    const gone = [...new Set(pressed)].filter((words) => !pages.includes(words));
    expect(gone, "The iPhone's test presses or looks for these words, and no page has them any more: change them in client/ios/App/AppUITests/AppUITests.swift too").toEqual([]);
  });
});
