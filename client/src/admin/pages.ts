/** The admin page's pages that are built, as the menu lists them. */
import { ADMIN } from "../route.js";
import type { IconName } from "./Icon.js";

export type PageName = "overview" | "live" | "visitors" | "countries" | "games" | "board" | "fair" | "links" | "returning" | "server";

export interface PageInfo {
  title: string;
  says: string;
  group: "Now" | "Analysis" | "Growth" | "System";
  icon: IconName;
  /** Its numbers are of a period, which can be picked. */
  period: boolean;
  /** On a phone the menu at the bottom has room for four; the others are under More. */
  phone: boolean;
}

export const PAGES: Record<PageName, PageInfo> = {
  overview: { title: "Overview", says: "How the game is doing", group: "Now", icon: "overview", period: true, phone: true },
  live: { title: "Live", says: "Rooms and games that are open right now", group: "Now", icon: "live", period: false, phone: true },
  visitors: { title: "Visitors", says: "Who opens the home page or an invite link", group: "Analysis", icon: "people", period: true, phone: true },
  countries: { title: "Countries", says: "Where visitors and players come from", group: "Analysis", icon: "countries", period: true, phone: false },
  games: { title: "Games", says: "How online games go", group: "Analysis", icon: "games", period: true, phone: true },
  board: { title: "Board", says: "What the tiles bring, the dice, and how games unfold", group: "Analysis", icon: "board", period: false, phone: false },
  fair: { title: "Fair play", says: "Whether the rules and the bots are fair", group: "Analysis", icon: "fair", period: true, phone: false },
  links: { title: "Links", says: "Which posts and groups bring players", group: "Growth", icon: "link", period: true, phone: false },
  returning: { title: "Coming back", says: "Whether players return, and which posts bring those who do", group: "Growth", icon: "back", period: true, phone: false },
  server: { title: "Server", says: "Whether it holds up: how full it is, lost connections, and problems", group: "System", icon: "server", period: true, phone: false },
};
export const PAGE_NAMES = Object.keys(PAGES) as PageName[];

/** The page an address asks for: `/admin/visitors`. Anything else is the overview. */
export const pageOf = (view: string): PageName => (Object.hasOwn(PAGES, view) ? (view as PageName) : "overview");
/** One room, opened. */
export const roomPathOf = (code: string): string => `${pathOf("live")}/${code}`;
export const pathOf = (page: PageName): string => (page === "overview" ? ADMIN : `${ADMIN}/${page}`);
