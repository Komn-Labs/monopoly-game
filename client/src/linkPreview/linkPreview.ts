/**
 * What WhatsApp, Discord or Facebook shows for a link to the game (15.1): a title, a line and a picture. For
 * vite.config.ts and the picture's script only: the page itself loads nothing from here.
 *
 * Those sites read the page without running its scripts, so the words must be in the page they are sent. A room
 * link needs other words than the home page, so the build makes a second page, `room.html`: the same page with an
 * invitation in it. The Worker sends that one for `/room/CODE` (server/src/worker.ts).
 *
 * The words follow the game's name by themselves. The picture can't: linkPreview.test.ts fails until it is made
 * again (`npm run make:preview`).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { GAME_NAME } from "../name.js";

/** Where the game is. A preview needs whole addresses. If the game moves with a new name, this changes too, with `.env.app` (a test compares them). */
export const SITE = "https://spinit.komnlabs.com";

/** WhatsApp, Facebook and Discord all show this shape whole. */
export const PICTURE_SIZE = { width: 1200, height: 630 };

/** The words drawn in the picture. The script keeps them inside the picture's file too, where the test reads them. */
export const PICTURE_WORDS = { name: GAME_NAME, line: "Roll, buy and trade with friends", facts: "Free online board game · 2 to 6 players · no sign-up" };

export const PICTURE = new URL("./preview.jpg", import.meta.url);

export type Kind = "home" | "room";

export const WORDS: Record<Kind, { title: string; description: string }> = {
  home: {
    title: `${GAME_NAME}: a free online board game`,
    description: "Buy streets, collect rent and trade with friends or computer players. 2 to 6 players, free, in your browser, no sign-up.",
  },
  room: {
    title: `Come and play ${GAME_NAME} with me`,
    description: "Open the link, type your name and take a seat. A free board game for 2 to 6 players, in your browser, no sign-up.",
  },
};

const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

type Tag = [by: "name" | "property", what: string, content: string];

/** The tags for the page's head. `picture`: the picture's file, whose address changes with it, as those sites keep a picture by its address. */
export function previewTags(kind: Kind, picture: Uint8Array): string {
  const { title, description } = WORDS[kind];
  const version = createHash("sha256").update(picture).digest("hex").slice(0, 8);
  const tags: Tag[] = [
    ["name", "description", description],
    ["property", "og:type", "website"],
    ["property", "og:site_name", GAME_NAME],
    ["property", "og:title", title],
    ["property", "og:description", description],
    // WhatsApp asks for it, and Facebook shows the page at this address instead: for a room the Worker puts the room's own here.
    ["property", "og:url", `${SITE}/`],
    ["property", "og:image", `${SITE}/preview.jpg?v=${version}`],
    ["property", "og:image:type", "image/jpeg"],
    ["property", "og:image:width", String(PICTURE_SIZE.width)],
    ["property", "og:image:height", String(PICTURE_SIZE.height)],
    ["property", "og:image:alt", `${GAME_NAME}: a toy city street at night, with the game's pieces, dice and chips`],
    // The big picture on X, which takes the rest from the tags above.
    ["name", "twitter:card", "summary_large_image"],
  ];
  return tags.map(([by, what, content]) => `<meta ${by}="${what}" content="${escape(content)}" />`).join("\n    ");
}

/** Where the tags go in index.html. */
export const PLACE = "<!-- %LINK_PREVIEW% -->";

export function linkPreview(): Plugin {
  const picture = readFileSync(PICTURE);
  // The page packed in our Android and iPhone apps has no address to share, so no preview.
  let inApp = false;
  return {
    name: "link-preview",
    configResolved: ({ mode }) => void (inApp = mode === "app"),
    transformIndexHtml: (page) => page.replace(PLACE, () => (inApp ? "" : previewTags("home", picture))),
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        if (inApp) return;
        const page = bundle["index.html"];
        const home = previewTags("home", picture);
        if (page?.type !== "asset" || !String(page.source).includes(home)) return this.error("the built page has no link preview: is its place still in index.html?");
        this.emitFile({ type: "asset", fileName: "room.html", source: String(page.source).replace(home, () => previewTags("room", picture)) });
        this.emitFile({ type: "asset", fileName: "preview.jpg", source: picture });
      },
    },
  };
}
