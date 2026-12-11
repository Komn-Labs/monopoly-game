/**
 * Copying the invite link (step 7.5). The Clipboard API exists only on secure
 * pages (https, or localhost): a friend's page opened over the local network
 * (http://192.168.…) has none. Then the text is selected in a hidden box and
 * copied the old way. If both fail, the page asks the player to copy the link
 * by hand. The browser's objects are passed in, so each path can be tested
 * without a page.
 */

/** The part of the browser `copyText` uses; tests pass plain ones. */
export interface CopyTools {
  clipboard?: Pick<Clipboard, "writeText"> | undefined;
  document?: Pick<Document, "createElement" | "execCommand"> & { body: Pick<HTMLElement, "appendChild" | "removeChild"> };
}

/** Copies `text`; true if it reached the clipboard. Never throws. */
export async function copyText(text: string, tools: CopyTools): Promise<boolean> {
  if (tools.clipboard) {
    try {
      await tools.clipboard.writeText(text);
      return true;
    } catch {
      // Refused (no permission, page not focused): try the old way.
    }
  }
  const doc = tools.document;
  if (!doc) return false;
  try {
    const box = doc.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    doc.body.appendChild(box);
    box.select();
    try {
      return doc.execCommand("copy");
    } finally {
      doc.body.removeChild(box);
    }
  } catch {
    return false;
  }
}

/** The browser's own tools, read when copying (a page without them gets none). */
export const browserCopyTools = (): CopyTools => ({
  clipboard: typeof navigator === "undefined" ? undefined : navigator.clipboard,
  document: typeof document === "undefined" ? undefined : document,
});
