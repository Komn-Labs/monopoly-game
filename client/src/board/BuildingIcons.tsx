import { useLook } from "../themes/ThemeRoot.js";

/** The theme's house icon. */
export function HouseIcon({ className = "tile__house" }: { className?: string }) {
  return useLook().icon("house", className);
}

/** The theme's hotel icon. */
export function HotelIcon({ className = "tile__hotel" }: { className?: string }) {
  return useLook().icon("hotel", className);
}
