import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LONGEST_ANSWER_MS, Notifications, type NotifyBrowser } from "./notifications.js";
import { NotifyAbout, NotifyBellView, NotifyHintView, NotifySwitchView, type NotifyView } from "./Notify.js";

const KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcx";
const bytes = (text: string) => Uint8Array.from(Buffer.from(text, "base64url")).buffer;

/** A browser with a push service that knows its own addresses, and a server that keeps the last one. */
function world({ permission = "default" as NotificationPermission, answer = "granted" as NotificationPermission, key = KEY as string | null, takes = true, stored = {} as Record<string, string>, worker = true, pushService = true, brave = false } = {}) {
  let made = 0;
  let subscription: any = null;
  const subscribe = vi.fn(async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
    if (!state.pushService) throw new DOMException("Registration failed - push service error", "AbortError");
    const endpoint = `https://fcm.googleapis.com/fcm/send/${++made}`;
    subscription = {
      endpoint,
      options: { applicationServerKey: Uint8Array.from(applicationServerKey).buffer },
      getKey: (name: string) => bytes(name === "auth" ? "BTBZMqHH6r4Tts7J_aSIgg" : KEY),
      unsubscribe: vi.fn(async () => {
        subscription = null;
        return true;
      }),
    };
    return subscription;
  });
  const shown = [{ close: vi.fn() }, { close: vi.fn() }];
  const said = vi.fn();
  const state = { permission, key, takes, pushService };
  const browser: NotifyBrowser = {
    permission: () => state.permission,
    ask: vi.fn(async () => (state.permission = answer)),
    worker: async () => (worker ? ({ active: { postMessage: said }, pushManager: { getSubscription: async () => subscription, subscribe }, getNotifications: async () => shown } as any) : null),
    isBrave: async () => brave,
  };
  const server = { key: vi.fn(async () => state.key), callAt: vi.fn(async () => state.takes), stop: vi.fn() };
  const store = { getItem: (name: string) => stored[name] ?? null, setItem: (name: string, value: string) => void (stored[name] = value) };
  const page = () => new Notifications(server, browser, store);
  return { state, stored, browser, server, subscribe, shown, said, page, notifications: page(), subscribed: () => subscription };
}

describe("notifications", () => {
  it("are offered only where the server has a key and the browser can", async () => {
    const { notifications, server, state } = world();
    expect(notifications.state()).toBe("none");
    await notifications.seated("ABCDE");
    expect(notifications.state()).toBe("off");
    state.key = null;
    await notifications.seated("ABCDE");
    expect(notifications.state()).toBe("none");
    const without = new Notifications(world().server, null, null);
    await without.seated("ABCDE");
    expect(without.state()).toBe("none");
    const iPhone = new Notifications(world().server, null, null, true);
    await iPhone.seated("ABCDE");
    expect(iPhone.state()).toBe("install");
    expect(server.callAt).not.toHaveBeenCalled();
  });

  it("ask the browser's question only at the press, then give the server this browser's address", async () => {
    const { notifications, browser, server, subscribe } = world();
    await notifications.seated("ABCDE");
    expect(browser.ask).not.toHaveBeenCalled();
    const pressed = notifications.turnOn();
    // At once: Safari must still see the press.
    expect(browser.ask).toHaveBeenCalledOnce();
    expect(notifications.busy()).toBe(true);
    await pressed;
    expect(subscribe).toHaveBeenCalledOnce();
    expect(server.callAt).toHaveBeenCalledExactlyOnceWith({ endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: KEY, auth: "BTBZMqHH6r4Tts7J_aSIgg" });
    expect([notifications.state(), notifications.busy(), notifications.problem()]).toEqual(["on", false, null]);
  });

  it("give the address again at every seat, also in a page opened later, and make no second one", async () => {
    const { notifications, page, server, subscribe } = world();
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    await notifications.seated("ABCDE");
    const later = page();
    await later.seated("ABCDE");
    expect(later.state()).toBe("on");
    expect([server.callAt.mock.calls.length, subscribe.mock.calls.length]).toEqual([3, 1]);
  });

  it("make a new address once the server has a new key", async () => {
    const { notifications, state, server, subscribe } = world();
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    state.key = KEY.replace("BCV", "BDV");
    await notifications.seated("ABCDE");
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(server.callAt).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: "https://fcm.googleapis.com/fcm/send/2" }));
  });

  it("stay off after a no, and say so", async () => {
    const { notifications, server } = world({ answer: "denied" });
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    expect([notifications.state(), notifications.problem()]).toEqual(["blocked", null]);
    expect(server.callAt).not.toHaveBeenCalled();
    // A question that is only closed can be asked again.
    const closed = world({ answer: "default" });
    await closed.notifications.seated("ABCDE");
    await closed.notifications.turnOn();
    expect(closed.notifications.state()).toBe("off");
  });

  it("say that it failed when the server or the browser refuses, and can be tried again", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const wrong of [{ takes: false }, { worker: false }, { pushService: false }, { takes: false, brave: true }]) {
      const { notifications, state } = world(wrong);
      await notifications.seated("ABCDE");
      await notifications.turnOn();
      expect([notifications.state(), notifications.problem(), notifications.busy()]).toEqual(["off", "failed", false]);
      state.takes = state.pushService = true;
      if (!("worker" in wrong)) {
        await notifications.turnOn();
        expect([notifications.state(), notifications.problem()]).toEqual(["on", null]);
      }
    }
    warned.mockRestore();
  });

  it("know why in Brave, which keeps its push service turned off, and work once the player turned it on there", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { notifications, state, server } = world({ pushService: false, brave: true });
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    expect([notifications.state(), notifications.problem()]).toEqual(["off", "brave"]);
    expect(server.callAt).not.toHaveBeenCalled();
    state.pushService = true;
    await notifications.turnOn();
    expect([notifications.state(), notifications.problem()]).toEqual(["on", null]);
    warned.mockRestore();
  });

  it("turned off: the server forgets the address at once and the browser gives it back, and a new page stays quiet", async () => {
    const { notifications, page, server, subscribed } = world();
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    await notifications.turnOff();
    expect(server.stop).toHaveBeenCalledOnce();
    expect(subscribed()).toBeNull();
    expect(notifications.state()).toBe("off");
    server.callAt.mockClear();
    const later = page();
    await later.seated("ABCDE");
    expect(server.callAt).not.toHaveBeenCalled();
  });

  it("are taken away in a page opened by a tap, but not in one that comes back behind another app, and when turned off", async () => {
    const { notifications, page, shown } = world();
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    await page().seated("ABCDE", false);
    expect(shown[0]!.close).not.toHaveBeenCalled();
    await page().seated("ABCDE");
    expect(shown[0]!.close).toHaveBeenCalledOnce();
    await notifications.turnOff();
    expect(shown[0]!.close).toHaveBeenCalledTimes(2);
  });

  it("are taken away once the player is back", async () => {
    const { notifications, shown } = world();
    await notifications.seated("ABCDE");
    await notifications.clear();
    expect(shown[0]!.close).not.toHaveBeenCalled();
    await notifications.turnOn();
    await notifications.clear();
    for (const one of shown) expect(one.close).toHaveBeenCalledOnce();
  });
});

describe("the room this page has", () => {
  it("is told to the service worker at every seat and on leaving, so that a tap leads to this page", async () => {
    const { notifications, said } = world();
    await notifications.seated("ABCDE");
    expect(said).not.toHaveBeenCalled();
    await notifications.turnOn();
    await notifications.seated("FGHIJ");
    await notifications.left();
    await notifications.left();
    expect(said.mock.calls).toEqual([[{ ask: "room", code: "ABCDE" }], [{ ask: "room", code: "FGHIJ" }], [{ ask: "room", code: null }]]);
  });
});

describe("a slow push service", () => {
  it("doesn't keep the button busy for ever", async () => {
    vi.useFakeTimers();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { notifications, subscribe } = world();
    await notifications.seated("ABCDE");
    subscribe.mockImplementationOnce(() => new Promise(() => {}));
    const pressed = notifications.turnOn();
    await vi.advanceTimersByTimeAsync(LONGEST_ANSWER_MS - 1);
    expect(notifications.busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await pressed;
    expect([notifications.state(), notifications.problem(), notifications.busy()]).toEqual(["off", "failed", false]);
    await notifications.turnOn();
    expect(notifications.state()).toBe("on");
    warned.mockRestore();
    vi.useRealTimers();
  });

  it("turned off while the address is on its way: the server isn't given it, and the browser takes it back", async () => {
    const { page, state, server, subscribe, subscribed } = world({ permission: "granted", stored: { "boardGame.notifications": "on" } });
    const make = subscribe.getMockImplementation()!;
    let arrives = () => {};
    subscribe.mockImplementationOnce(async (how) => {
      await new Promise<void>((done) => (arrives = done));
      return make(how);
    });
    const notifications = page();
    const seated = notifications.seated("ABCDE");
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled());
    const off = notifications.turnOff();
    arrives();
    await Promise.all([seated, off]);
    expect([notifications.state(), server.callAt.mock.calls.length, subscribed()]).toEqual(["off", 0, null]);
    expect(state.permission).toBe("granted");
  });

  it("turned off and at once on again: the server has the address that works", async () => {
    const { notifications, server, subscribed } = world();
    await notifications.seated("ABCDE");
    await notifications.turnOn();
    const first = subscribed();
    let taken = () => {};
    const unsubscribe = first.unsubscribe.getMockImplementation();
    first.unsubscribe.mockImplementation(async () => {
      await new Promise<void>((done) => (taken = done));
      return unsubscribe();
    });
    const off = notifications.turnOff();
    await vi.waitFor(() => expect(first.unsubscribe).toHaveBeenCalled());
    const on = notifications.turnOn();
    taken();
    await Promise.all([off, on]);
    expect(notifications.state()).toBe("on");
    expect(server.callAt).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: subscribed().endpoint }));
    expect(subscribed().endpoint).not.toBe(first.endpoint);
  });
});

describe("what the player sees of it", () => {
  const view = (given: Partial<NotifyView> = {}): NotifyView => ({ state: "off", busy: false, problem: null, onTurnOn: () => {}, onTurnOff: () => {}, ...given });
  const about = (given: Partial<NotifyView>) => renderToStaticMarkup(<NotifyAbout {...view(given)} onInstall={() => {}} />);

  it("is nothing where it can't work", () => {
    const none = view({ state: "none" });
    expect(renderToStaticMarkup(<><NotifyBellView {...none} /><NotifySwitchView {...none} className="" /><NotifyHintView {...none} /></>)).toBe("");
  });

  it("is a bell that says if it is on, also to who can't see it", () => {
    expect(renderToStaticMarkup(<NotifyBellView {...view()} />)).toContain('aria-label="Notifications are off"');
    expect(renderToStaticMarkup(<NotifyBellView {...view({ state: "on" })} />)).toContain('aria-label="Notifications are on"');
  });

  it("offers in its sheet the one thing to do in each state", () => {
    const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)/g)].map(([, words]) => words);
    expect(buttons(about({}))).toEqual(["Turn on"]);
    expect(buttons(about({ busy: true }))).toEqual(["Turning on…"]);
    expect(buttons(about({ state: "on" }))).toEqual(["Turn off"]);
    expect(buttons(about({ state: "install" }))).toEqual(["Show me how"]);
    expect(buttons(about({ state: "blocked" }))).toEqual([]);
    expect(about({ state: "blocked" })).toContain("Your browser blocks notifications");
    expect(about({ problem: "failed" })).toContain("couldn’t turn them on");
    // Trying again never helps there: the sheet, the menu and the hint name the setting.
    const brave = view({ problem: "brave" });
    for (const html of [about(brave), renderToStaticMarkup(<NotifySwitchView {...brave} className="" />), renderToStaticMarkup(<NotifyHintView {...brave} />)]) {
      expect(html).toContain("Use Google services for push messaging");
    }
  });

  it("is a switch in the game's menu, and offered after missing something only while it is off", () => {
    expect(renderToStaticMarkup(<NotifySwitchView {...view({ state: "on" })} className="x" />)).toMatch(/aria-pressed="true".*Notifications on/);
    expect(renderToStaticMarkup(<NotifySwitchView {...view()} className="x" />)).toMatch(/aria-pressed="false".*Notifications off/);
    expect(renderToStaticMarkup(<NotifyHintView {...view()} />)).toContain("Notify me next time");
    for (const state of ["on", "blocked", "install"] as const) expect(renderToStaticMarkup(<NotifyHintView {...view({ state })} />)).toBe("");
  });
});
