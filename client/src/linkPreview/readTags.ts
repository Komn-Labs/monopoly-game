/** For the checks: a page's `<meta>` tags as WhatsApp and Facebook read them, without running its scripts. */
export function readTags(page: string): Map<string, string> {
  const plain = (text: string): string => text.replaceAll("&lt;", "<").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  return new Map([...page.matchAll(/<meta (?:name|property)="([^"]*)" content="([^"]*)"/g)].map(([, what, content]) => [what!, plain(content!)]));
}
