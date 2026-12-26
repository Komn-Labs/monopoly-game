import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NewVersionView } from "../app/NewVersionScreen.js";
import { OutdatedScreen } from "../screens/OnlineScreens.js";
import { UpdateView, firstTry } from "./UpdateScreen.js";

describe("a server with other rules", () => {
  it("has the website and the app update themselves, and offers a try only when that didn't work", () => {
    expect(renderToStaticMarkup(<OutdatedScreen inApp={false} />)).toContain("Updating the game…");
    const [working, failed] = [true, false].map((updating) => renderToStaticMarkup(<NewVersionView updating={updating} onUpdate={() => {}} />));
    expect(working).not.toContain("<button");
    expect(failed).toContain("Update</button>");
    expect(renderToStaticMarkup(<OutdatedScreen inApp />)).toContain("Updating the game…");
  });

  it("offers another try only once it failed, and a game on one screen always", () => {
    const [working, failed] = [false, true].map((state) => renderToStaticMarkup(<UpdateView failed={state} onRetry={() => {}} />));
    expect(working).not.toContain("Try again");
    expect(failed).toContain("Try again");
    for (const html of [working, failed]) expect(html).toContain('href="/local"');
  });

  it("updates by itself once for each version", () => {
    const items = new Map<string, string>();
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
    expect(firstTry(storage, "old")).toBe(true);
    expect(firstTry(storage, "old")).toBe(false);
    expect(firstTry(storage, "new")).toBe(true);
  });
});
