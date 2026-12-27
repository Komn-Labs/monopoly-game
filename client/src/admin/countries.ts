/** Country names and flags for the admin page: the browser knows both. */
const NAMES = new Intl.DisplayNames("en", { type: "region", fallback: "none" });

/** "Sri Lanka" for `LK`; `??`: the server doesn't know (server/src/countries.ts). */
export const countryName = (code: string): string => (/^[A-Z]{2}$/.test(code) && NAMES.of(code)) || "Country not known";

/** Two letters as a flag. Windows has no flags: it shows the letters. */
export const countryFlag = (code: string): string => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)) : "");
