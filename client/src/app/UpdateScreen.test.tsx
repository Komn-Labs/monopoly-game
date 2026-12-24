import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OutdatedScreen } from "../screens/OnlineScreens.js";
import { UpdateView, firstTry } from "./UpdateScreen.js";

describe("a server with other rules", () => {
  it("has the website reload, and the app update itself", () => {
    expect(renderToStaticMarkup(<OutdatedScreen inApp={false} />)).toContain("Reload");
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
