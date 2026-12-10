/**
 * Cleaning up what people type, so that names and chat can't look like
 * something else: no control characters, no invisible or direction-changing
 * characters, no stretches of spaces.
 */

/** Characters that change nothing you can see, or the order text is shown in: zero-width spaces and joiners, direction marks and overrides, the byte order mark, soft hyphens. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}͏ᅟᅠ឴឵ㅤﾠ]/gu;

/** Every kind of space turned into a plain one, and runs of them into one. */
const SPACES = /[\p{Zs}\s]+/gu;

/**
 * A player's name: normalized (so "é" typed two ways is one name), with
 * hidden characters removed and spaces squeezed and trimmed. May come out empty.
 */
export function cleanName(name: string): string {
  return name.normalize("NFC").replace(HIDDEN, "").replace(SPACES, " ").trim();
}

/**
 * A chat message: line breaks and other control characters become spaces,
 * spaces are squeezed and the ends trimmed. Direction overrides and other
 * hidden characters go, but the joiner that builds emoji like 👨‍👩‍👧 stays.
 */
export function cleanChat(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[​‌‎‏‪-‮⁠-⁤⁦-⁩﻿­]/g, "")
    .replace(SPACES, " ")
    .trim();
}
