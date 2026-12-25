import { useEffect } from "react";
import { HOME, PRIVACY, TERMS, followLink } from "../route.js";
import { LEGAL_TITLES, LegalText, type LegalTextName } from "./LegalText.js";

/** `/privacy` and `/terms`: a page to read. Needs no server, and no pictures. */
export function LegalPage({ name }: { name: LegalTextName }) {
  useEffect(() => {
    const before = document.title;
    document.title = `${LEGAL_TITLES[name]} · ${before}`;
    window.scrollTo(0, 0);
    return () => void (document.title = before);
  }, [name]);
  return (
    <main className="legal-page">
      <a className="legal-page__back" href={HOME} onClick={(event) => followLink(event, HOME)}>
        ← Back to the game
      </a>
      <h1>{LEGAL_TITLES[name]}</h1>
      <LegalText name={name} />
      <LegalLinks />
    </main>
  );
}

/** The way to both pages, at the foot of the home and invite pages. */
export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Privacy and terms">
      <a href={PRIVACY} onClick={(event) => followLink(event, PRIVACY)}>
        Privacy policy
      </a>
      <a href={TERMS} onClick={(event) => followLink(event, TERMS)}>
        Terms of use
      </a>
    </nav>
  );
}
