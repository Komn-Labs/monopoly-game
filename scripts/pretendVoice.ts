/**
 * What Chrome's pretend microphone plays in the online check: ten seconds that
 * sound a little like speech, over and over, as a WAV file.
 *
 * Chrome's own pretend sound is one very short beep a second. The page looks for
 * sound five times a second (`LISTEN_EVERY_MS` in client/src/game/liveCall.ts), so
 * the two can stay in step and every beep fall between two looks: then nobody is
 * shown as speaking, though the sound arrives. Real speech has no such gaps.
 */
const RATE = 48_000;
const SECONDS = 10;
/** A syllable begins this often, and sounds for most of it. No multiple of the page's looks, or they would keep in step again. */
const SYLLABLE = 0.37;
const SOUNDS_FOR = 0.3;

export function pretendVoice(): Buffer {
  const samples = RATE * SECONDS;
  const file = Buffer.alloc(44 + samples * 2);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + samples * 2, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // plain samples
  file.writeUInt16LE(1, 22); // one channel
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const time = i / RATE;
    // Each syllable has a pitch of its own and swells and fades: Chrome takes a steady tone for noise and removes it.
    const pitch = 130 + ((Math.floor(time / SYLLABLE) * 37) % 90);
    const into = (time % SYLLABLE) / SOUNDS_FOR;
    const loudness = into < 1 ? Math.sin(Math.PI * into) : 0;
    let wave = 0;
    for (let overtone = 1; overtone <= 8; overtone++) wave += Math.sin(2 * Math.PI * pitch * overtone * time) / overtone;
    file.writeInt16LE(Math.round(wave * loudness * 9000), 44 + i * 2);
  }
  return file;
}
