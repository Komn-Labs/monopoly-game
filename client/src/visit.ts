/**
 * What the page says of itself when it connects, for the numbers of the admin
 * page (docs/ADMIN.md, section 6): what it is shown on, and whether it is the
 * home page or a room's link. Not which room, and nothing about who.
 */
import type { Route } from "./route.js";

export interface Shown {
  /** The phone layout, and a finger. */
  phone: boolean;
  touch: boolean;
}

export const deviceName = ({ phone, touch }: Shown): "phone" | "tablet" | "computer" => (phone && touch ? "phone" : touch ? "tablet" : "computer");
export const firstPage = ({ page }: Route): "home" | "invite" => (page === "room" ? "invite" : "home");
