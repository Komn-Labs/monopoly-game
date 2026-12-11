/**
 * Which pages may connect (step 9.1). The page and the server are hosted
 * apart (SPEC.md Part 2, D: the page on Cloudflare Pages, the server on
 * Render), so a browser connects across sites and the server must name the
 * page's address. `CLIENT_ORIGIN` holds it, or several separated by commas
 * (say the pages.dev address and a custom domain). Plain code, tested on its own.
 *
 * This is the browser's cross-site rule (CORS), not a lock: a program can still
 * connect from anywhere, and the server's own checks (6.9) are what keep a game safe.
 */

/** The origins in `CLIENT_ORIGIN` ("https://a.example, https://b.example"); undefined when unset or empty. */
export function parseOrigins(value: string | undefined): string[] | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const origins = value.split(",").map((part) => part.trim()).filter((part) => part !== "");
  return origins.map((origin) => {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`CLIENT_ORIGIN: "${origin}" isn't an address like https://example.com`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error(`CLIENT_ORIGIN: "${origin}" must start with https:// (or http:// on your own computer)`);
    }
    if (url.pathname !== "/" || url.search || url.hash) {
      throw new Error(`CLIENT_ORIGIN: "${origin}" must be only the page's address, with no path (${url.origin})`);
    }
    // A browser sends its origin without a trailing slash: compare like with like.
    return url.origin;
  });
}
