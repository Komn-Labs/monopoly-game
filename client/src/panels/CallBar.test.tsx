import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CallPerson, CallView } from "../game/liveCall.js";
import { CallBar, CallMark, type CallControl } from "./CallBar.js";

const person = (id: string, change: Partial<CallPerson> = {}): CallPerson => ({ id, name: id, muted: false, speaking: false, blocked: false, link: "ok", ...change });
const callOf = (change: Partial<CallView>): CallControl => {
  const view: CallView = { status: "out", muted: false, people: [], problem: null, ...change };
  return { view: () => view, subscribe: () => () => {}, join: async () => {}, leave: () => {}, setMuted: () => {} };
};
const bar = (change: Partial<CallView>, canJoin = true) => renderToStaticMarkup(<CallBar call={callOf(change)} me="Ann" colorOf={() => "#f00"} canJoin={canJoin} />);

describe("the live chat in the chat panel", () => {
  it("offers to join, and says who is there", () => {
    const page = bar({ people: [person("Ben", { speaking: true }), person("Cal", { muted: true })] });
    expect(page).toContain("Join live chat");
    expect(page).not.toContain("Mute");
    expect(page).toContain("Ben: speaking");
    expect(page).toContain("Cal: muted");
  });

  it("has Mute and Leave for someone in it, and says when a voice can't get through", () => {
    const page = bar({ status: "in", people: [person("Ann"), person("Ben", { link: "failed" })] });
    expect(page).toContain(">You<");
    expect(page).toMatch(/Mute<\/button>/);
    expect(page).toMatch(/Leave call<\/button>/);
    expect(page).toContain("can&#x27;t connect");
    expect(bar({ status: "in", muted: true, people: [person("Ann", { muted: true })] })).toContain("Unmute");
  });

  it("gives a watcher no button, and nothing at all while nobody is in it", () => {
    expect(bar({ people: [person("Ben")] }, false)).not.toContain("<button");
    expect(bar({}, false)).toBe("");
  });

  it("says who is blocked, and nothing more about them", () => {
    const page = bar({ people: [person("Ben", { blocked: true, muted: true, link: "failed" })] });
    expect(page).toContain("Ben: blocked");
    expect(page).not.toContain("connect<");
  });

  it("marks the button of a folded chat only while this player is in it", () => {
    expect(renderToStaticMarkup(<CallMark call={callOf({ people: [person("Ben")] })} />)).toBe("");
    expect(renderToStaticMarkup(<CallMark call={callOf({ status: "in" })} />)).toContain("Live chat on");
  });
});
