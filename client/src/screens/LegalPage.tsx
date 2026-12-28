import { useEffect } from "react";
import { InstallButton } from "../app/InstallButton.js";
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

/** The way to both pages, at the foot of the home and invite pages; on the home page also to the home screen (13.8), and `short`, one word each. */
export function LegalLinks({ install = false, short = false }: { install?: boolean; short?: boolean }) {
  return (
    <nav className="legal-links" aria-label="Privacy and terms">
      <a href={PRIVACY} onClick={(event) => followLink(event, PRIVACY)}>
        {short ? "Privacy" : "Privacy policy"}
      </a>
      <a href={TERMS} onClick={(event) => followLink(event, TERMS)}>
        {short ? "Terms" : "Terms of use"}
      </a>
      {install && <InstallButton className="text-button legal-links__install" />}
    </nav>
  );
}
