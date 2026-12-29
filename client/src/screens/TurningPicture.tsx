import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { openImage, tryHard } from "../loading/heldPictures.js";

/** One picture made twice: whole, and for a phone. */
export interface TwoSizes {
  wide: string;
  phone: string;
}

const matches = (query: string): boolean => typeof window !== "undefined" && (window.matchMedia?.(query).matches ?? false);

/**
 * A picture for decoration that has another file on a page where `phone` (a media query) is true. When the page is turned, the
 * picture it had stays until the other one is here: a phone with no internet can't get it. (Not <source>, which leaves a
 * broken picture then, and Chrome doesn't even say so.) One that never came leaves what is behind it.
 * Once it has come it has the class `is-here`, for a page that lets its pictures appear gently.
 */
export function TurningPicture({ of, phone, className = "" }: { of: TwoSizes; phone: string; className?: string }) {
  const watch = useCallback(
    (changed: () => void): (() => void) => {
      const query = window.matchMedia(phone);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    [phone],
  );
  const wanted = useSyncExternalStore(watch, () => matches(phone), () => false) ? of.phone : of.wide;
  const [shown, setShown] = useState<string | null>(wanted);
  const [here, setHere] = useState(false);
  useEffect(() => {
    if (shown === wanted) return;
    let over = false;
    const ask = () => void tryHard(() => openImage(wanted)).then((came) => came && !over && setShown(wanted));
    ask();
    window.addEventListener("online", ask);
    return () => {
      over = true;
      window.removeEventListener("online", ask);
    };
  }, [shown, wanted]);
  return shown && <img className={`${className} ${here ? "is-here" : ""}`.trim() || undefined} src={shown} alt="" onLoad={() => setHere(true)} onError={() => setShown(null)} />;
}
