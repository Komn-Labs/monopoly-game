/**
 * What the phone parts of the browser check share (13.1, 13.2): the sizes, a page opened like a phone,
 * and the look at one page or window for what a thumb needs.
 */
import type { Devtools } from "./browserTools.js";

export const SIZES = {
  "small phone": { width: 360, height: 640 },
  phone: { width: 390, height: 844 },
  "phone sideways": { width: 844, height: 390 },
  "big phone": { width: 430, height: 932 },
  "tablet upright": { width: 768, height: 1024 },
  "tablet sideways": { width: 1180, height: 820 },
} as const;
export type SizeName = keyof typeof SIZES;
/** The phones; the tablets have a check of their own (check-tablet.ts). */
export const SIZE_NAMES: readonly SizeName[] = ["small phone", "phone", "phone sideways"];
export const TABLET_SIZES: readonly SizeName[] = ["tablet upright", "tablet sideways"];

/** What a notch, rounded corners and the line at the bottom take from each side of the screen. */
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Size { width: number; height: number; insets?: Insets }

export async function resize(page: Devtools, size: SizeName | Size): Promise<void> {
  const { width, height, insets = { top: 0, right: 0, bottom: 0, left: 0 } }: Size = typeof size === "string" ? SIZES[size] : size;
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setSafeAreaInsetsOverride", { insets });
}

/**
 * Waits until the page has taken its new shape: no word, button or window has moved for three looks in a row, 50 ms
 * apart (a second at most, for a page where something always moves). Sooner than a fixed wait on a quick computer, and safer on a slow one.
 */
export const settle = (page: Devtools): Promise<void> =>
  page.evaluate<void>(`(async () => {
    const shape = () => [...document.querySelectorAll(".dialog, .sheet, .terms, h1, h2, p, button, a, input, .graph__plot")].slice(0, 200).map((el) => { const r = el.getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top) + "," + Math.round(r.width) + "," + Math.round(r.height); }).join(" ") + innerWidth;
    let last = "", same = 0;
    for (let i = 0; i < 20 && same < 3; i++) {
      await new Promise((next) => setTimeout(next, 50));
      const now = shape();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  })()`);

/**
 * What a tap needs, of the top window (a window over the board, a sheet, the terms) or, with none open, of
 * the page: every button, link and box at least 44 × 44 px (a checkbox or a radio by its label), and the
 * window wholly on the screen, never wider than it. The board's tiles are for the long press (13.5), not this.
 */
export const AUDIT = `(() => {
  // The screen itself. Not innerWidth and innerHeight: on a phone those grow with a page that is too wide, and would hide it.
  const { clientWidth: wide, clientHeight: high } = document.documentElement;
  const root = [...document.querySelectorAll(".dialog-backdrop, .sheet-backdrop, .terms-backdrop")].pop();
  const win = root ? root.querySelector(".dialog, .sheet, .terms") ?? root : null;
  const scope = root ?? document;
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && r.right > 0 && r.left < wide + 1; };
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.title || el.className || el.tagName).replace(/\\s+/g, " ").trim().slice(0, 30);
  const target = (el) => (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? el.closest("label") ?? el : el);
  const small = [...new Set([...scope.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab]")].map(target))]
    .filter(shown)
    .filter((el) => !el.closest(".tile"))
    .map((el) => [el, el.getBoundingClientRect()])
    .filter(([, r]) => r.width < 43.5 || r.height < 43.5)
    .map(([el, r]) => name(el) + " " + Math.round(r.width) + "×" + Math.round(r.height));
  // A button cut off by the side of the screen (the page itself may hide it, so its width says nothing). A row that slides may hold some.
  const cut = [...scope.querySelectorAll("button, a[href], input:not([type=hidden])")].filter(shown).filter((el) => !el.closest(".tile, .phone-players"))
    .filter((el) => { const r = el.getBoundingClientRect(); return r.right > wide + 1 || r.left < -1; }).map(name);
  let outside = null;
  if (win) { const r = win.getBoundingClientRect(); if (!(r.left >= -0.5 && r.top >= -0.5 && r.right <= wide + 0.5 && r.bottom <= high + 0.5)) outside = Math.round(r.left) + "," + Math.round(r.top) + " to " + Math.round(r.right) + "," + Math.round(r.bottom) + " on " + wide + " × " + high; }
  const sideways = document.documentElement.scrollWidth > wide + 1;
  return { small, cut, outside, sideways, width: document.documentElement.scrollWidth, screen: wide, window: win ? String(win.className).split(" ")[0] : null };
})()`;

export interface Audit {
  small: string[];
  cut: string[];
  outside: string | null;
  sideways: boolean;
  width: number;
  screen: number;
  window: string | null;
}

/**
 * Looks at the page (or its top window) at each size, and says what is wrong, worded with `what`;
 * leaves the page at `back`. A page that is only to be seen in some sizes passes `sizes`.
 */
export async function auditSizes(page: Devtools, what: string, back: SizeName, problem: (message: string) => void, sizes: readonly SizeName[] = SIZE_NAMES): Promise<void> {
  for (const size of sizes) {
    await resize(page, size);
    await settle(page);
    const seen = await page.evaluate<Audit>(AUDIT);
    if (seen.small.length > 0) problem(`${what}, ${size}: too small to tap (under 44 × 44): ${seen.small.join("; ")}`);
    if (seen.cut.length > 0) problem(`${what}, ${size}: cut off at the side of the screen: ${seen.cut.join("; ")}`);
    if (seen.outside) problem(`${what}, ${size}: the ${seen.window} is not wholly on the screen (${seen.outside})`);
    if (seen.sideways) problem(`${what}, ${size}: the page is ${seen.width} px wide on a ${seen.screen} px screen`);
  }
  await resize(page, back);
  await settle(page);
}

/** Pairs of buttons, links and boxes that lie over each other: a tap on one would be the other's. (A button inside another box is no pair, nor is what has scrolled out of sight in a part that scrolls.) `within`: only in there, as in an open window. */
export const overlaps = (within = "body"): string => `(() => {
  const seen = (el) => {
    const { top, right, bottom, left } = el.getBoundingClientRect();
    const box = { top, right, bottom, left };
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowY === "visible") continue;
      const frame = up.getBoundingClientRect();
      box.top = Math.max(box.top, frame.top); box.right = Math.min(box.right, frame.right); box.bottom = Math.min(box.bottom, frame.bottom); box.left = Math.max(box.left, frame.left);
    }
    return box;
  };
  const all = [...document.querySelector(${JSON.stringify(within)}).querySelectorAll("button, a[href], input:not([type=hidden])")].filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden").map((el) => [el, seen(el)]);
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 20);
  const found = [];
  all.forEach(([a, r], i) => all.slice(i + 1).forEach(([b, q]) => {
    const wide = Math.min(r.right, q.right) - Math.max(r.left, q.left), high = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
    if (wide > 1 && high > 1 && !a.contains(b) && !b.contains(a)) found.push(name(a) + " and " + name(b));
  }));
  return found;
})()`;
export const OVERLAPS = overlaps();

/** Whether the middle and the edges of the first shown element matching `selector` can be seen and hit now; else where it is, or what lies over it. */
export const inSight = (selector: string): string => `(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length > 0);
  if (!el) return "not there";
  const r = el.getBoundingClientRect();
  const { clientWidth: wide, clientHeight: high } = document.documentElement;
  if (r.top < -0.5 || r.left < -0.5 || r.bottom > high + 0.5 || r.right > wide + 0.5) return "at " + Math.round(r.left) + "," + Math.round(r.top) + " to " + Math.round(r.right) + "," + Math.round(r.bottom) + " on " + wide + " × " + high;
  for (const y of [r.top + 3, r.top + r.height / 2, r.bottom - 3]) {
    const hit = document.elementFromPoint(r.left + r.width / 2, y);
    if (hit !== el && !el.contains(hit) && !hit?.contains(el)) return "under " + (hit?.className || hit?.tagName || "nothing");
  }
  return "";
})()`;

/** Screens as small as a keyboard leaves them on Android, where it makes the page shorter (on an iPhone it lies over the page, which Chrome can't show). */
export const WITH_KEYBOARD: ReadonlyArray<readonly [name: string, size: Size]> = [
  ["on a small phone", { width: 360, height: 330 }],
  ["on a phone", { width: 390, height: 430 }],
  ["on a big phone", { width: 412, height: 464 }],
];
