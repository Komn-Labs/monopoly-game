/** The layout stays while the player types, and changes when the device is turned (13.6). */
import { describe, expect, it } from "vitest";
import { SteadyLayout } from "./steadyLayout.js";

/** A page of this size, where under 540 px high is a phone's layout. */
function page(width: number, height: number) {
  const at = { width, height, typing: false };
  const layout = new SteadyLayout({ matches: () => at.height <= 540, width: () => at.width, typing: () => at.typing });
  let told = 0;
  const leave = layout.subscribe(() => told++);
  const size = (w: number, h: number) => {
    Object.assign(at, { width: w, height: h });
    layout.resized();
  };
  return { at, layout, size, leave, told: () => told };
}

describe("the layout of a page", () => {
  it("follows the page's size, and says so once", () => {
    const { layout, size, told } = page(960, 600);
    expect(layout.now()).toBe(false);
    size(960, 400);
    expect(layout.now()).toBe(true);
    size(960, 380);
    expect(told()).toBe(1);
  });

  it("stays while a keyboard makes the page short, also as it closes", () => {
    const { at, layout, size, told } = page(960, 600);
    at.typing = true;
    size(960, 300);
    expect(layout.now()).toBe(false);
    // The box loses the focus before the keyboard is gone: the page is still short.
    at.typing = false;
    expect(layout.now()).toBe(false);
    size(960, 600);
    expect(layout.now()).toBe(false);
    expect(told()).toBe(0);
  });

  it("changes when the device is turned, typing or not", () => {
    const { at, layout, size } = page(960, 600);
    at.typing = true;
    size(600, 500);
    expect(layout.now()).toBe(true);
  });

  it("asks the size again after everyone has left, and tells nobody who has", () => {
    const { at, layout, leave, told } = page(960, 600);
    leave();
    at.height = 400;
    layout.resized();
    expect(told()).toBe(0);
    expect(layout.now()).toBe(true);
  });
});
