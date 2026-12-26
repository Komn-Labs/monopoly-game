/** The loading page and its panel, as they are drawn. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingScreen } from "./LoadingScreen.js";
import { PicturesPage, PicturesPanel } from "./PicturesPage.js";
import { Street, WaitPanel } from "./WaitPanel.js";

const count = (html: string, part: string) => html.split(part).length - 1;

describe("the street that builds itself", () => {
  it("is a progress bar screen readers can read, with ten lots built as it goes", () => {
    const html = renderToStaticMarkup(<Street progress={0.34} label="Waking up" valueText="Waking the banker" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="35"');
    expect(html).toContain('aria-valuetext="Waking the banker"');
    expect(count(html, 'class="street__lot ')).toBe(10);
    expect(count(html, "street__lot--built")).toBe(3);
    // The fourth lot is under way.
    expect(html).toContain("--share:0.400");
  });
});

describe("the wait panel", () => {
  it("while the server wakes: the title, the steps so far, the one going on, and a tip", () => {
    const html = renderToStaticMarkup(<WaitPanel kind="server" server="waking" look="city" />);
    expect(html).toContain("The city is waking up");
    expect(count(html, "loading__step--done")).toBe(2);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("The game server sleeps when the city is quiet");
    expect(html).toContain('role="status"');
    expect(html).toContain("loading__tip");
  });

  it("in Model city, in its own words and look", () => {
    const html = renderToStaticMarkup(<WaitPanel kind="server" server="waking" look="city" />);
    expect(html).toContain('data-look="city"');
    expect(html).toContain("The city is waking up");
    expect(html).toContain("Switching the streetlights on");
  });

  it("shows the game at once on a page of its own, and folds it away on a page that stays usable", () => {
    expect(renderToStaticMarkup(<WaitPanel kind="rejoin" server="waking" look="city" />)).toContain("Roll the dice");
    const compact = renderToStaticMarkup(<WaitPanel kind="server" server="waking" look="city" compact note="You can type your name meanwhile." />);
    expect(compact).not.toContain("Roll the dice");
    expect(compact).toContain("Play while you wait");
    expect(compact).toContain('aria-expanded="false"');
    expect(compact).toContain("You can type your name meanwhile.");
  });

  it("says when the server is ready: every step done, the street built, a way to close it", () => {
    const html = renderToStaticMarkup(<WaitPanel kind="server" server="connected" look="city" compact onFinished={() => {}} />);
    expect(html).toContain("Doors open");
    expect(count(html, "loading__step--done")).toBe(4);
    expect(count(html, "street__lot--built")).toBe(10);
    expect(html).toContain(">Close<");
    expect(html).not.toContain("loading__tip");
  });
});

describe("the loading page", () => {
  it("is a whole page for getting back into a game, with the game to play meanwhile", () => {
    const html = renderToStaticMarkup(<LoadingScreen kind="rejoin" server="connecting" />);
    expect(html).toContain('class="loading-page"');
    expect(html).toContain("Getting back to your game");
    expect(html).toContain("Finding your seat");
    expect(html).toContain("lap__board");
  });
});

describe("the loading page while the server is too busy", () => {
  it("says so and offers the way home; else it has no such button", () => {
    const html = renderToStaticMarkup(<LoadingScreen kind="rejoin" server="connected" busy="The server is busy" onHome={() => {}} />);
    expect(html).toContain("The server is busy");
    expect(html).toContain("Go to the home page");
    expect(renderToStaticMarkup(<LoadingScreen kind="rejoin" server="connected" />)).not.toContain("home page");
  });
});

describe("the page while the pictures arrive", () => {
  const wait = { done: 12, total: 48, ready: false };

  it("says how many have come, as a progress bar too", () => {
    const html = renderToStaticMarkup(<PicturesPanel wait={wait} />);
    expect(html).toContain("Loading pictures: 12 of 48");
    expect(html).toContain('aria-valuenow="25"');
    expect(html).toContain("loading__tip");
  });

  it("is only the dark page for the first moment, so it doesn't flash past on a second visit", () => {
    const html = renderToStaticMarkup(<PicturesPage wait={wait} />);
    expect(html).toContain('class="loading-page"');
    expect(html).not.toContain("Loading pictures");
  });
});
