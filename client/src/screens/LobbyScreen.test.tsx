import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { LobbyScreen } from "./OnlineScreens.js";

const lobby: OnlineLobby = {
  status: "lobby",
  connected: true,
  comingBack: false,
  error: null,
  create: async () => {},
  join: async () => {},
};

describe("LobbyScreen with a shared link", () => {
  it("puts the code from the address in the code box and says who invited", () => {
    const html = renderToStaticMarkup(<LobbyScreen lobby={lobby} invitedTo="KQWXZT" />);
    expect(html).toContain('value="KQWXZT"');
    expect(html).toContain("You were invited to room");
  });

  it("the link back to the one-screen game goes to the home page, not to the room", () => {
    expect(renderToStaticMarkup(<LobbyScreen lobby={lobby} invitedTo="KQWXZT" />)).toContain('href="/"');
  });

  it("without a link the code box is empty and nothing is said about an invitation", () => {
    const html = renderToStaticMarkup(<LobbyScreen lobby={lobby} />);
    expect(html).not.toContain("invited");
    expect(html).not.toContain('value="KQWXZT"');
  });

  it("doesn't talk about an invitation while getting back to a game", () => {
    const html = renderToStaticMarkup(<LobbyScreen lobby={{ ...lobby, comingBack: true }} invitedTo="KQWXZT" />);
    expect(html).not.toContain("invited");
  });
});
