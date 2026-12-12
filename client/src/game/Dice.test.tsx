/** The dice are cubes turned to show their value. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dice } from "./Dice.js";
import type { Tumble } from "./diceTumble.js";

const tumble: Tumble = [
  { ms: 1200, spin: [360, -360, 0], drift: 0.3, lift: 0.4 },
  { ms: 2700, spin: [-1080, 1080, 360], drift: -0.5, lift: 0.2 },
];

const count = (html: string, part: string) => html.split(part).length - 1;

describe("3D dice", () => {
  it("turns each cube to the face with its value", () => {
    const html = renderToStaticMarkup(<Dice dice={[3, 5]} tumble={null} />);
    expect(html).toContain("die__cube--show-3");
    expect(html).toContain("die__cube--show-5");
    expect(html).toContain("Die showing 3");
    expect(html).not.toContain("die--rolling");
  });

  it("has six faces on each, with 21 pips in all", () => {
    const html = renderToStaticMarkup(<Dice dice={[1, 1]} tumble={null} />);
    expect(count(html, "die__face ")).toBe(12);
    expect(count(html, 'class="pip"')).toBe(42);
  });

  it("is already turned to the roll while rolling, so it slows down onto it", () => {
    const html = renderToStaticMarkup(<Dice dice={[4, 6]} tumble={tumble} />);
    expect(count(html, "die--rolling")).toBe(2);
    expect(html).toContain("die__cube--show-4");
    expect(html).toContain("die__cube--show-6");
  });

  it("moves each die its own way", () => {
    const html = renderToStaticMarkup(<Dice dice={[4, 6]} tumble={tumble} />);
    expect(html).toContain("--roll-time:1200ms;--spin-x:360deg;--spin-y:-360deg");
    expect(html).toContain("--roll-time:2700ms;--spin-x:-1080deg;--spin-y:1080deg");
  });
});
