/** What a tap on a touch screen explains (13.6). The taps themselves are checked in a browser (scripts/check-tablet.ts). */
import { describe, expect, it } from "vitest";
import { tipOf } from "./TapTips.js";

interface Part {
  tag: string;
  title?: string;
  disabled?: boolean;
  attributes?: Record<string, string>;
}

/** The innermost of `parts`, each inside the one before it: enough of an element for `tipOf`. */
function inside(...parts: Part[]): Element {
  let element: Element | null = null;
  for (const { tag, title, disabled, attributes = {} } of parts) {
    const all: Record<string, string> = { ...attributes, ...(title === undefined ? {} : { title }) };
    const parent: Element | null = element;
    const self = {
      disabled,
      getAttribute: (name: string) => all[name] ?? null,
      hasAttribute: (name: string) => name in all,
      closest(selectors: string): Element | null {
        const fits = selectors.split(",").map((one) => one.trim()).some((one) => {
          const attribute = /^\[(\w+)(?:=(\w+))?\]$/.exec(one);
          return attribute ? all[attribute[1]!] !== undefined && (attribute[2] === undefined || all[attribute[1]!] === attribute[2]) : one === tag;
        });
        return fits ? (self as unknown as Element) : (parent?.closest(selectors) ?? null);
      },
    };
    element = self as unknown as Element;
  }
  return element!;
}

describe("a tap on a touch screen", () => {
  it("explains what has a tooltip and does nothing itself, also from inside it", () => {
    expect(tipOf(inside({ tag: "span", title: "In jail" }))?.text).toBe("In jail");
    expect(tipOf(inside({ tag: "span", title: "In jail" }, { tag: "svg" }))?.text).toBe("In jail");
  });

  it("explains a button that can't be used, and only does the work of one that can", () => {
    const why = "You can offer a trade before you roll";
    expect(tipOf(inside({ tag: "button", title: why, disabled: true }, { tag: "svg" }))?.text).toBe(why);
    expect(tipOf(inside({ tag: "button", title: why, attributes: { "aria-disabled": "true" } }))?.text).toBe(why);
    expect(tipOf(inside({ tag: "button", title: "Offer a trade", disabled: false }))).toBeNull();
    expect(tipOf(inside({ tag: "div", title: "Ben" }, { tag: "button", disabled: false }))).toBeNull();
  });

  it("says nothing where there is no tooltip, or where the button says why itself", () => {
    expect(tipOf(null)).toBeNull();
    expect(tipOf(inside({ tag: "div" }))).toBeNull();
    expect(tipOf(inside({ tag: "div", title: "" }))).toBeNull();
    expect(tipOf(inside({ tag: "button", title: "Not now", attributes: { "aria-disabled": "true", "data-says-why": "" } }))).toBeNull();
  });
});
