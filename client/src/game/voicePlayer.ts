/**
 * One voice at a time. Voice messages play only when the player presses play;
 * starting one pauses any other, and while the player records they are all
 * quiet, or the microphone would pick them up.
 */
export class VoicePlayer {
  private recordings = 0;
  /** Pauses the message that is playing, if one is. */
  private pausePlaying: (() => void) | null = null;

  /** The player records: every voice is quiet until the returned function is called. */
  hold(): () => void {
    this.recordings += 1;
    this.pausePlaying?.();
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.recordings -= 1;
    };
  }

  /**
   * A message has started, and `pause` pauses it: any other is paused, or this
   * one during a recording. Call the returned function when it stops.
   */
  started(pause: () => void): () => void {
    if (this.recordings > 0) {
      pause();
      return () => {};
    }
    this.pausePlaying?.();
    this.pausePlaying = pause;
    return () => {
      // One stopped by another starting must not forget the other.
      if (this.pausePlaying === pause) this.pausePlaying = null;
    };
  }
}

export const voicePlayer = new VoicePlayer();
