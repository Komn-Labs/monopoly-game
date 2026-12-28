/**
 * A theme is the values of the style sheets' variables (docs/THEMES.md, section 7). So the sheets every theme shares
 * name no colour themselves, and a theme sets every variable: one it forgot would show Model city's colour in it.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES } from "@game/shared";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*.*?\*\//gs, "");

/** What every theme is drawn with. */
const SHARED = { "styles.css": read("../styles.css"), "effects.css": read("../effects.css"), "game.css": read("./game.css"), "tablet.css": read("./tablet.css") };
const CITY = read("./city/city.css");

/** Every colour in a sheet but black and white, which draw shadows and shine in every theme, and pictures. */
const colorsIn = (css: string) =>
  (css.replace(/url\("[^"]*"\)/g, "").match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\([^)]*\)/gi) ?? []).filter((color) => !/^rgb\((0 0 0|255 255 255) \//.test(color));

/** The variables a sheet sets, with their values. */
const variablesIn = (css: string) => [...css.matchAll(/(?<=[{;]\s*)(--[\w-]+)\s*:\s*([^;}]+)/g)].map(([, name, value]) => ({ name: name!, value: value! }));
const namesIn = (css: string) => new Set(variablesIn(css).map(({ name }) => name));

/** The values a sheet may give: the plain page's own, which are variables too. */
const withoutPlainValues = (css: string) => css.replace(/--(?:plain|effect|die|pip)-[\w-]+\s*:[^;]+;/g, "");

/** What a theme's sheet leaves to Model city. */
const forgottenBy = (css: string) => [...namesIn(CITY)].filter((name) => !namesIn(css).has(name));

describe("the style sheets every theme shares", () => {
  it.each(Object.entries(SHARED))("%s names no colour of its own", (_name, css) => {
    expect(colorsIn(withoutPlainValues(css))).toEqual([]);
  });

  it("notice a colour, but not a shadow or shine", () => {
    expect(colorsIn(".a { color: #f6ead8; background: rgb(10 20 30 / 0.5); box-shadow: 0 0 1px rgb(0 0 0 / 0.4), 0 0 1px rgb(255 255 255 / 0.4); }")).toEqual(["#f6ead8", "rgb(10 20 30 / 0.5)"]);
  });

  it("use only variables that exist, and none that is its own value (it would have none)", () => {
    const everySheet = [...Object.values(SHARED), CITY].join("\n");
    // Set by the components, on the element.
    const components = readdirSync(new URL("..", import.meta.url), { recursive: true, encoding: "utf8" })
      .filter((path) => /(?<!\.test)\.tsx?$/.test(path))
      .map((path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8"))
      .join("\n");
    // Those with a value to fall back on (`var(--x, 0px)`) may be missing.
    const used = new Set([...everySheet.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name!));
    expect([...used].filter((name) => !namesIn(everySheet).has(name) && !components.includes(`"${name}"`))).toEqual([]);
    expect(variablesIn(everySheet).filter(({ name, value }) => value.includes(`var(${name})`))).toEqual([]);
  });
});

describe("a theme's own style sheet", () => {
  it.each(THEMES.map(({ id }) => id))("sets every variable: %s", (id) => {
    expect(forgottenBy(read(`./${id}/${id}.css`))).toEqual([]);
  });

  it("has the loading page's colours too, which win over Model city's", () => {
    const loading = read("../loading/loading.css");
    expect(loading).toContain(":where([data-look]) {");
    const colors = [...namesIn(loading)].filter((name) => name.startsWith("--l-"));
    for (const { id } of THEMES.filter((theme) => theme.id !== "city")) {
      const own = read(`./${id}/${id}.css`).match(new RegExp(`^\\[data-look="${id}"\\] \\{([^}]*)\\}`, "m"))?.[1] ?? "";
      expect(colors.filter((name) => !namesIn(`{${own}`).has(name)), id).toEqual([]);
    }
  });

  it("is told of one it forgot", () => {
    expect(forgottenBy(CITY.replace(/--panel-rim:[^;]+;/, ""))).toEqual(["--panel-rim"]);
  });
});
