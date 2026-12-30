/** The little of a JPEG file that the link preview's picture needs: its size, and a comment written inside it, which no one sees. */

const COMMENT = 0xfe;
/** The parts that say how large the picture is (SOF0 to SOF15, without the three that are something else). */
const isSize = (kind: number): boolean => kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind);

export function readJpeg(file: Uint8Array): { width: number; height: number; comment?: string } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (view.getUint16(0) !== 0xffd8) throw new Error("Not a JPEG picture");
  let comment: string | undefined;
  // Part after part: FF, its kind, and its length (which counts itself).
  for (let at = 2; at + 4 <= file.length; at += 2 + view.getUint16(at + 2)) {
    const kind = view.getUint8(at + 1);
    if (kind === COMMENT) comment = new TextDecoder().decode(file.subarray(at + 4, at + 2 + view.getUint16(at + 2)));
    if (isSize(kind)) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), comment };
  }
  throw new Error("A JPEG picture without a size");
}

/** The comment goes behind the first part, which says that it is a JPEG and must stay first. */
export function withComment(file: Uint8Array, comment: string): Uint8Array {
  const at = 4 + new DataView(file.buffer, file.byteOffset, file.byteLength).getUint16(4);
  const text = new TextEncoder().encode(comment);
  const length = text.length + 2;
  return Uint8Array.from([...file.subarray(0, at), 0xff, COMMENT, length >> 8, length & 0xff, ...text, ...file.subarray(at)]);
}
