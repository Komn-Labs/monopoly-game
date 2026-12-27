/** What the admin page does when it can't show what the server said. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LiveAnswer } from "../../../server/src/adminApi.js";
import { AdminGuard, RETRY_MS } from "./AdminGuard.js";
import { LivePage } from "./LivePage.js";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The guard as React runs it, without a page to draw it on. */
const guard = () => {
  const made = new AdminGuard({ children: "the dashboard" });
  made.setState = ((next: { crashed: boolean }) => void (made.state = next)) as typeof made.setState;
  const crash = () => {
    made.state = AdminGuard.getDerivedStateFromError();
    made.componentDidCatch(new Error("no such words"));
  };
  return { made, crash, shown: () => renderToStaticMarkup(<>{made.render()}</>) };
};

it("an answer of the game server before the new version is what it is for", () => {
  const old = { now: 0, connections: 1, maxRooms: 100, rooms: [] } as unknown as LiveAnswer;
  expect(() => renderToStaticMarkup(<LivePage live={old} />)).toThrow();
});

it("says what is going on, and tries again by itself until it works", async () => {
  const { crash, shown } = guard();
  expect(shown()).toBe("the dashboard");
  for (let time = 0; time < 3; time++) {
    crash();
    expect(shown()).toContain("a new version has just gone live");
    await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
    expect(shown()).toContain("One moment");
    await vi.advanceTimersByTimeAsync(1);
    expect(shown()).toBe("the dashboard");
  }
});

it("tries nothing more once the page is left", async () => {
  const { made, crash, shown } = guard();
  crash();
  made.componentWillUnmount();
  await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
  expect(shown()).toContain("One moment");
});
