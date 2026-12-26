import { useEffect, useState } from "react";

/** How long a tip stays, unless something else is tapped first. */
const TIP_MS = 2600;

interface Tip {
  text: string;
  /** The middle of what was tapped, and its top, on the screen. */
  x: number;
  y: number;
}

/**
 * What a tap on `target` explains: the nearest tooltip (`title`), if tapping there does nothing else. A button that
 * works does its work instead; one that can't be used says why (its title), as pointing at it does with a mouse.
 */
export function tipOf(target: Element | null): { element: Element; text: string } | null {
  const element = target?.closest("[title]");
  const text = element?.getAttribute("title");
  if (!element || !text) return null;
  const acts = target!.closest("button, a, [role=button], input, select");
  if (!acts) return { element, text };
  if (acts.hasAttribute("data-says-why")) return null;
  const off = (acts as HTMLButtonElement).disabled === true || acts.getAttribute("aria-disabled") === "true";
  return off ? { element, text } : null;
}

/**
 * On a touch screen a tooltip opens on a tap (13.6): a finger can't point. The game screen has it. Heard on the whole
 * page, so every `title` there works, also on a disabled button (which hears no clicks of its own).
 */
export function TapTips() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    const onUp = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      const found = tipOf(document.elementFromPoint(event.clientX, event.clientY));
      if (!found) return setTip(null);
      const box = found.element.getBoundingClientRect();
      setTip({ text: found.text, x: box.left + box.width / 2, y: box.top });
    };
    // Turned, the page puts everything elsewhere: the tip would point at nothing.
    const onResize = () => setTip(null);
    document.addEventListener("pointerup", onUp);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerup", onUp);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => setTip(null), TIP_MS);
    return () => clearTimeout(timer);
  }, [tip]);
  // Kept on the screen: 130 px is half the widest a tip gets.
  const x = tip ? Math.min(window.innerWidth - 138, Math.max(138, tip.x)) : 0;
  return (
    // Always there, empty or not: a screen reader reads out what comes into it, not a new one.
    <div role="status">
      {tip && (
        <p className={`tap-tip ${tip.y < 90 ? "tap-tip--under" : ""}`} style={{ left: x, top: tip.y }}>
          {tip.text}
        </p>
      )}
    </div>
  );
}
