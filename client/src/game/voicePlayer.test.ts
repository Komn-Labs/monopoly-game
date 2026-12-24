import { describe, expect, it } from "vitest";
import { VoicePlayer } from "./voicePlayer.js";

/** Voice messages on a pretend page: pausing one lets go of it, as the audio control does. */
function setUp() {
  const player = new VoicePlayer();
  const playing = new Set<string>();
  const start = (name: string) => {
    let stopped = () => {};
    playing.add(name);
    const stop = () => {
      playing.delete(name);
      stopped();
    };
    stopped = player.started(stop);
    return stop;
  };
  return { player, start, playing: () => [...playing] };
}

describe("voice messages", () => {
  it("play one at a time: starting one pauses the other", () => {
    const { start, playing } = setUp();
    start("Ann");
    start("Ben");
    expect(playing()).toEqual(["Ben"]);
    start("Cal");
    expect(playing()).toEqual(["Cal"]);
  });

  it("can be played again after they stop", () => {
    const { start, playing } = setUp();
    start("Ann")();
    expect(playing()).toEqual([]);
    start("Ann");
    start("Ben");
    expect(playing()).toEqual(["Ben"]);
  });

  it("are all quiet while the player records", () => {
    const { player, start, playing } = setUp();
    start("Ann");
    const recorded = player.hold();
    expect(playing()).toEqual([]);
    start("Ben");
    expect(playing()).toEqual([]);
    recorded();
    recorded();
    start("Ben");
    expect(playing()).toEqual(["Ben"]);
    player.hold();
    expect(playing()).toEqual([]);
  });
});
