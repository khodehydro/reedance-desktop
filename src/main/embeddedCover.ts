/**
 * Cover art embedded in the song file's own metadata (Studio 1.0.63).
 *
 * Header-only, like the rest of src/main/media.ts: the picture bytes are cut
 * out of the tag exactly as stored — never decoded, resized or re-encoded — so
 * the cover in the pack is the very image the music file carries.
 *
 * - MP3: ID3v2.2 `PIC`, ID3v2.3 / 2.4 `APIC` (unsynchronisation, the extended
 *   header and v2.4 per-frame flags are honoured).
 * - M4A: `moov/udta/meta/ilst/covr/data` (iTunes-style).
 * - WAV: an `id3 ` / `ID3 ` RIFF chunk holding an ID3v2 tag.
 *
 * When a tag holds several pictures, the front cover (picture type 3) wins,
 * then the first one. Anything malformed simply yields no cover: a broken tag
 * must never stop the audio import.
 */

export interface EmbeddedPicture {
  /** The image bytes exactly as stored in the tag. */
  data: Buffer;
  /** What the tag says (`image/jpeg`, `PNG`, …); the caller sniffs the bytes anyway. */
  declaredMime: string;
  /** ID3 picture type (3 = front cover); M4A `covr` has none (reported as 3). */
  pictureType: number;
}

/** Larger pictures are ignored (same ceiling as a selected cover file). */
const MAX_PICTURE_BYTES = 8 * 1024 * 1024;

export function findEmbeddedCover(buffer: Buffer, extension: "mp3" | "m4a" | "wav"): EmbeddedPicture | null {
  try {
    if (extension === "m4a") return m4aCover(buffer);
    if (extension === "wav") return wavCover(buffer);
    return id3Cover(buffer, 0);
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- */
/* ID3v2                                                             */
/* ---------------------------------------------------------------- */

function syncsafe(buffer: Buffer, at: number): number {
  return ((buffer[at] & 0x7f) << 21) | ((buffer[at + 1] & 0x7f) << 14) | ((buffer[at + 2] & 0x7f) << 7) | (buffer[at + 3] & 0x7f);
}

/** Undo ID3 unsynchronisation: every `FF 00` becomes `FF`. */
function resync(data: Buffer): Buffer {
  if (!data.includes(0xff)) return data;
  const out = Buffer.alloc(data.length);
  let length = 0;
  for (let index = 0; index < data.length; index += 1) {
    out[length++] = data[index];
    if (data[index] === 0xff && data[index + 1] === 0x00) index += 1;
  }
  return out.subarray(0, length);
}

/** Index just after the terminator of a string in `encoding` (0/3 = one zero byte, 1/2 = two, aligned). */
function skipString(data: Buffer, from: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let index = from; index + 1 < data.length; index += 2) {
      if (data[index] === 0 && data[index + 1] === 0) return index + 2;
    }
    return -1;
  }
  const end = data.indexOf(0, from);
  return end < 0 ? -1 : end + 1;
}

function apicPicture(body: Buffer): EmbeddedPicture | null {
  const encoding = body[0];
  const mimeEnd = body.indexOf(0, 1);
  if (mimeEnd < 0) return null;
  const declaredMime = body.subarray(1, mimeEnd).toString("latin1");
  const pictureType = body[mimeEnd + 1];
  const dataStart = skipString(body, mimeEnd + 2, encoding);
  if (dataStart < 0 || dataStart >= body.length) return null;
  return { data: body.subarray(dataStart), declaredMime, pictureType };
}

function picPicture(body: Buffer): EmbeddedPicture | null {
  // v2.2: encoding, 3-byte image format ("JPG" / "PNG"), picture type, description, data.
  const encoding = body[0];
  const declaredMime = body.subarray(1, 4).toString("latin1");
  const pictureType = body[4];
  const dataStart = skipString(body, 5, encoding);
  if (dataStart < 0 || dataStart >= body.length) return null;
  return { data: body.subarray(dataStart), declaredMime, pictureType };
}

function pick(pictures: EmbeddedPicture[]): EmbeddedPicture | null {
  const usable = pictures.filter((picture) => picture.data.length > 0 && picture.data.length <= MAX_PICTURE_BYTES);
  return usable.find((picture) => picture.pictureType === 3) ?? usable[0] ?? null;
}

function id3Cover(buffer: Buffer, at: number): EmbeddedPicture | null {
  if (buffer.length < at + 10 || buffer.toString("latin1", at, at + 3) !== "ID3") return null;
  const major = buffer[at + 3];
  if (major < 2 || major > 4) return null;
  const flags = buffer[at + 5];
  const size = syncsafe(buffer, at + 6);
  let tag = buffer.subarray(at + 10, Math.min(buffer.length, at + 10 + size));
  // v2.2 / v2.3: unsynchronisation applies to the whole tag. v2.4: per frame.
  if (major < 4 && flags & 0x80) tag = resync(tag);
  let offset = 0;
  if (major >= 3 && flags & 0x40 && tag.length >= 4) {
    // Extended header: v2.3 size excludes its own 4 bytes, v2.4 is syncsafe and includes them.
    offset = major === 3 ? 4 + tag.readUInt32BE(0) : syncsafe(tag, 0);
  }
  const pictures: EmbeddedPicture[] = [];
  const header = major === 2 ? 6 : 10;
  while (offset + header <= tag.length) {
    const id = tag.toString("latin1", offset, offset + (major === 2 ? 3 : 4));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // padding or garbage
    const frameSize = major === 2 ? tag.readUIntBE(offset + 3, 3) : major === 4 ? syncsafe(tag, offset + 4) : tag.readUInt32BE(offset + 4);
    const frameFlags = major === 2 ? 0 : tag.readUInt16BE(offset + 8);
    const start = offset + header;
    const end = start + frameSize;
    if (frameSize <= 0 || end > tag.length) break;
    if (id === "APIC" || id === "PIC") {
      let body = tag.subarray(start, end);
      let usable = true;
      if (major === 4) {
        // v2.4 format flags: 0x08 compression, 0x04 encryption (unsupported), 0x02 unsync, 0x01 data length indicator.
        if (frameFlags & 0x000c) usable = false;
        if (frameFlags & 0x0001) body = body.subarray(4);
        if (frameFlags & 0x0002) body = resync(body);
      } else if (major === 3 && frameFlags & 0x00c0) {
        usable = false; // v2.3 compression / encryption
      }
      if (usable) {
        const picture = id === "PIC" ? picPicture(body) : apicPicture(body);
        if (picture) pictures.push(picture);
      }
    }
    offset = end;
  }
  return pick(pictures);
}

/* ---------------------------------------------------------------- */
/* WAV: ID3 chunk                                                    */
/* ---------------------------------------------------------------- */

function wavCover(buffer: Buffer): EmbeddedPicture | null {
  if (buffer.length < 12 || buffer.toString("latin1", 0, 4) !== "RIFF" || buffer.toString("latin1", 8, 12) !== "WAVE") return null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("latin1", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "id3 " || id === "ID3 ") return id3Cover(buffer.subarray(offset + 8, Math.min(buffer.length, offset + 8 + size)), 0);
    offset += 8 + size + (size % 2);
  }
  return null;
}

/* ---------------------------------------------------------------- */
/* M4A: moov/udta/meta/ilst/covr                                     */
/* ---------------------------------------------------------------- */

interface Box {
  type: string;
  start: number; // payload start
  end: number;
}

function boxes(buffer: Buffer, from: number, to: number): Box[] {
  const out: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > to) break;
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) break;
    out.push({ type, start: offset + header, end: offset + size });
    offset += size;
  }
  return out;
}

function child(buffer: Buffer, parent: Box | { start: number; end: number }, type: string): Box | undefined {
  return boxes(buffer, parent.start, parent.end).find((box) => box.type === type);
}

function m4aCover(buffer: Buffer): EmbeddedPicture | null {
  const moov = child(buffer, { start: 0, end: buffer.length }, "moov");
  if (!moov) return null;
  const udta = child(buffer, moov, "udta");
  const metaBox = udta ? child(buffer, udta, "meta") : undefined;
  if (!metaBox) return null;
  // `meta` is a full box (4 bytes version + flags) in ISO files; QuickTime writes it without.
  const fullBox = buffer.readUInt32BE(metaBox.start) === 0;
  const meta = { start: metaBox.start + (fullBox ? 4 : 0), end: metaBox.end };
  const ilst = child(buffer, meta, "ilst");
  const covr = ilst ? child(buffer, ilst, "covr") : undefined;
  if (!covr) return null;
  const pictures: EmbeddedPicture[] = [];
  for (const data of boxes(buffer, covr.start, covr.end)) {
    if (data.type !== "data" || data.end - data.start < 8) continue;
    const kind = buffer.readUInt32BE(data.start) & 0xffffff; // 13 JPEG, 14 PNG, 27 BMP
    const declaredMime = kind === 13 ? "image/jpeg" : kind === 14 ? "image/png" : kind === 27 ? "image/bmp" : "";
    pictures.push({ data: buffer.subarray(data.start + 8, data.end), declaredMime, pictureType: 3 });
  }
  return pick(pictures);
}
