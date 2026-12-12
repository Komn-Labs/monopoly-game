/**
 * Where the game server is (step 9.1). The page and the server are hosted
 * apart (SPEC.md Part 2, D), so a built page is told the server's address by
 * the build setting `VITE_GAME_SERVER_URL` (on Cloudflare Pages, a variable of
 * the project). Unset, the page connects to its own address: the dev server
 * and `vite preview` forward /socket.io to the game server.
 */

/**
 * The server's origin from the build setting, or undefined for the page's own.
 * Only the origin: Socket.IO would take a path ("…/api") for a namespace and
 * silently never reach the game, so a path is dropped (and said).
 */
export function serverOrigin(value: string | undefined, warn: (message: string) => void = console.warn): string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    warn(`VITE_GAME_SERVER_URL "${value}" isn't an address like https://example.com; connecting to this page's own address`);
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    warn(`VITE_GAME_SERVER_URL "${value}" must start with https://; connecting to this page's own address`);
    return undefined;
  }
  if (url.pathname !== "/" || url.search || url.hash) warn(`VITE_GAME_SERVER_URL "${value}": only its origin is used (${url.origin})`);
  return url.origin;
}
