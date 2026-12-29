import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nameOf, shellOf } from "../../appFiles.js";

const chunk = (fileName: string, imports: string[] = [], css: string[] = []) => ({ fileName, imports, viteMetadata: { importedCss: new Set(css) } });

describe("what every visitor's phone keeps", () => {
  it("is the page's script with all it imports, their styles and the letters, and no part fetched only when needed", () => {
    const parts = new Map([chunk("assets/shared.js", ["assets/index.js"], ["assets/shared.css"]), chunk("assets/AdminPage.js", [], ["assets/AdminPage.css"])].map((part) => [part.fileName, part]));
    const entry = chunk("assets/index.js", ["assets/shared.js"], ["assets/index.css"]);
    const assets = ["/assets/AdminPage.css", "/assets/AdminPage.js", "/assets/coin.webp", "/assets/index.css", "/assets/index.js", "/assets/letters.woff2", "/assets/shared.css", "/assets/shared.js"];
    expect(shellOf(entry, (name) => parts.get(name), assets)).toEqual(["/assets/index.css", "/assets/index.js", "/assets/letters.woff2", "/assets/shared.css", "/assets/shared.js"]);
  });

  it("leaves out the letters of a theme no phone shows", () => {
    // The names the build gives them, from the files in the theme's folder.
    const fonts = readdirSync(new URL("../themes/kingdom/fonts", import.meta.url)).filter((name) => name.endsWith(".woff2"));
    expect(fonts).toHaveLength(2);
    const assets = fonts.map((name) => `/assets/${name.replace(".woff2", "-hash.woff2")}`);
    expect(shellOf(chunk("assets/index.js"), () => undefined, [...assets, "/assets/cabin-hash.woff2"])).toEqual(["/assets/cabin-hash.woff2", "/assets/index.js"]);
  });
});

describe("a build's name", () => {
  it("is another one when any part changed, also when only the page's security rules did", () => {
    const parts = { assets: ["/assets/a.js"], page: "<html>", worker: "code", rules: "default-src 'none'" };
    expect(nameOf({ ...parts })).toBe(nameOf(parts));
    const others = [{ assets: ["/assets/b.js"] }, { page: "<html lang>" }, { worker: "code2" }, { rules: "default-src 'self'" }].map((other) => nameOf({ ...parts, ...other }));
    expect(new Set([nameOf(parts), ...others]).size).toBe(5);
  });
});
