import { describe, expect, it } from "vitest";
import { copyText, type CopyTools } from "./copyText.js";

/** A stand-in page: records what the old way copied, and whether its box was cleaned up. */
function page(copies: boolean | "throws") {
  const copied: string[] = [];
  const inPage: object[] = [];
  const box = { value: "", style: {}, setAttribute: () => {}, select: () => {} };
  const document = {
    createElement: () => box,
    execCommand: (command: string) => {
      if (copies === "throws") throw new Error("not allowed");
      if (copies && command === "copy") copied.push(box.value);
      return copies;
    },
    body: { appendChild: (node: object) => void inPage.push(node), removeChild: (node: object) => void inPage.splice(inPage.indexOf(node), 1) },
  } as unknown as CopyTools["document"];
  return { document, copied, inPage };
}

describe("copyText", () => {
  it("uses the clipboard when the page has one", async () => {
    const written: string[] = [];
    const { document, copied } = page(true);
    expect(await copyText("link", { clipboard: { writeText: async (text) => void written.push(text) }, document })).toBe(true);
    expect(written).toEqual(["link"]);
    expect(copied).toEqual([]);
  });

  it("copies the old way on a page without a clipboard (http on the local network), and leaves nothing behind", async () => {
    const { document, copied, inPage } = page(true);
    expect(await copyText("link", { clipboard: undefined, document })).toBe(true);
    expect(copied).toEqual(["link"]);
    expect(inPage).toEqual([]);
  });

  it("copies the old way when the clipboard refuses", async () => {
    const { document, copied } = page(true);
    const refusing = { writeText: () => Promise.reject(new Error("denied")) };
    expect(await copyText("link", { clipboard: refusing, document })).toBe(true);
    expect(copied).toEqual(["link"]);
  });

  it("says false, without throwing, when nothing can copy", async () => {
    const refusing = { writeText: () => Promise.reject(new Error("denied")) };
    expect(await copyText("link", { clipboard: refusing, document: page(false).document })).toBe(false);
    const throwing = page("throws");
    expect(await copyText("link", { clipboard: undefined, document: throwing.document })).toBe(false);
    expect(throwing.inPage).toEqual([]);
    expect(await copyText("link", {})).toBe(false);
  });
});
