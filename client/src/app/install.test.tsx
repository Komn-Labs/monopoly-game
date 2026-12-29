import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { InstallButtonView, InstallSheet } from "./InstallButton.js";
import { Offer, wayToInstall, type InstallOffer } from "./install.js";
import { UpdateBarView } from "./UpdateBar.js";

const phone = { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile", touchPoints: 5, installed: false, inApp: false };
const iPhone = { ...phone, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" };
const iPad = { ...phone, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15" };

describe("the way to the home screen", () => {
  it("is Chrome's question once it offered, a sheet on an iPhone or iPad, and nothing where neither works", () => {
    expect(wayToInstall(phone, false)).toBeNull();
    expect(wayToInstall(phone, true)).toBe("ask");
    expect(wayToInstall(iPhone, false)).toBe("show");
    expect(wayToInstall(iPad, false)).toBe("show");
    expect(wayToInstall({ ...iPad, touchPoints: 0 }, false)).toBeNull(); // A Mac.
  });

  it("is not offered in the installed game, or in our own apps", () => {
    for (const device of [phone, iPhone])
      for (const offered of [true, false]) {
        expect(wayToInstall({ ...device, installed: true }, offered)).toBeNull();
        expect(wayToInstall({ ...device, inApp: true }, offered)).toBeNull();
      }
  });
});

describe("Chrome's offer", () => {
  const made = () => Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(async () => {}) }) as unknown as InstallOffer & { prompt: ReturnType<typeof vi.fn> };
  it("is caught, asked once, and gone when the game is installed", async () => {
    const page = new EventTarget();
    const offer = new Offer();
    const told = vi.fn();
    offer.subscribe(told);
    offer.listen(page as Window);
    expect(offer.here()).toBe(false);
    const first = made();
    page.dispatchEvent(first);
    expect([first.defaultPrevented, offer.here(), told.mock.calls.length]).toEqual([true, true, 1]);
    await offer.ask();
    await offer.ask();
    expect(first.prompt).toHaveBeenCalledOnce();
    expect(offer.here()).toBe(false);
    page.dispatchEvent(made());
    expect(offer.here()).toBe(true);
    page.dispatchEvent(new Event("appinstalled"));
    expect(offer.here()).toBe(false);
  });
});

describe("what is shown", () => {
  it("a button only when there is a way", () => {
    const button = (way: "ask" | "show" | null) => renderToStaticMarkup(<InstallButtonView way={way} className="x" onAsk={() => {}} />);
    expect(button(null)).toBe("");
    for (const way of ["ask", "show"] as const) expect(button(way)).toContain("Install the app");
  });

  it("the three steps on an iPhone, and the bar for a new version", () => {
    const sheet = renderToStaticMarkup(<InstallSheet onClose={() => {}} />);
    expect(sheet.match(/<li>/g)).toHaveLength(3);
    for (const words of ["Add to Home Screen", 'aria-label="Share"', "Close"]) expect(sheet).toContain(words);
    expect(renderToStaticMarkup(<UpdateBarView updating={false} onUpdate={() => {}} onLater={() => {}} />)).toContain("New version");
    expect(renderToStaticMarkup(<UpdateBarView updating onUpdate={() => {}} onLater={() => {}} />)).toContain("Updating…");
  });
});
