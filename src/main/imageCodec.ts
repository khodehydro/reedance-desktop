/**
 * Minimal image codec for generated covers (1.0.22): PNG decode/encode (pure
 * JS on fflate's zlib) and JPEG decode/encode (jpeg-js), plus a centered crop.
 * Used only to cut Gemini's 16:9 output to the exact 5:3 ReeTalk cover.
 */
import { unzlibSync, zlibSync } from "fflate";
import jpeg from "jpeg-js";

export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPng(buffer: Buffer): boolean {
  return buffer.length > 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE);
}

export function isJpeg(buffer: Buffer): boolean {
  return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undo one row's PNG filter (tight loop per filter type: this is the hot path for 2K covers). */
function unfilterRow(filter: number, raw: Uint8Array, src: number, out: Uint8Array, dst: number, up: number, stride: number, bpp: number): void {
  switch (filter) {
    case 0:
      out.set(raw.subarray(src, src + stride), dst);
      return;
    case 1:
      for (let x = 0; x < bpp; x += 1) out[dst + x] = raw[src + x];
      for (let x = bpp; x < stride; x += 1) out[dst + x] = (raw[src + x] + out[dst + x - bpp]) & 0xff;
      return;
    case 2:
      if (up < 0) out.set(raw.subarray(src, src + stride), dst);
      else for (let x = 0; x < stride; x += 1) out[dst + x] = (raw[src + x] + out[up + x]) & 0xff;
      return;
    case 3:
      if (up < 0) {
        for (let x = 0; x < bpp; x += 1) out[dst + x] = raw[src + x];
        for (let x = bpp; x < stride; x += 1) out[dst + x] = (raw[src + x] + (out[dst + x - bpp] >> 1)) & 0xff;
      } else {
        for (let x = 0; x < bpp; x += 1) out[dst + x] = (raw[src + x] + (out[up + x] >> 1)) & 0xff;
        for (let x = bpp; x < stride; x += 1) out[dst + x] = (raw[src + x] + ((out[dst + x - bpp] + out[up + x]) >> 1)) & 0xff;
      }
      return;
    case 4:
      if (up < 0) {
        // Paeth with no row above is the "Sub" predictor.
        for (let x = 0; x < bpp; x += 1) out[dst + x] = raw[src + x];
        for (let x = bpp; x < stride; x += 1) out[dst + x] = (raw[src + x] + out[dst + x - bpp]) & 0xff;
      } else {
        for (let x = 0; x < bpp; x += 1) out[dst + x] = (raw[src + x] + out[up + x]) & 0xff;
        for (let x = bpp; x < stride; x += 1) {
          const a = out[dst + x - bpp];
          const b = out[up + x];
          const c = out[up + x - bpp];
          const p = a + b - c;
          const pa = p > a ? p - a : a - p;
          const pb = p > b ? p - b : b - p;
          const pc = p > c ? p - c : c - p;
          out[dst + x] = (raw[src + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
        }
      }
      return;
    default:
      throw new Error(`bad PNG filter ${filter}`);
  }
}

/** Decode an 8-bit, non-interlaced PNG (gray, gray+alpha, RGB, RGBA, palette; 16-bit is reduced to 8). */
export function decodePng(buffer: Buffer): RgbaImage {
  if (!isPng(buffer)) throw new Error("not a PNG file");
  let offset = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let transparency: Buffer | null = null;
  const idat: Buffer[] = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === "PLTE") palette = body;
    else if (type === "tRNS") transparency = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (!width || !height) throw new Error("PNG has no header");
  if (interlace !== 0) throw new Error("interlaced PNG is not supported");
  if (!(depth === 8 || depth === 16)) throw new Error(`PNG bit depth ${depth} is not supported`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6];
  if (!channels) throw new Error(`PNG color type ${colorType} is not supported`);
  if (colorType === 3 && depth !== 8) throw new Error("only 8-bit palette PNGs are supported");
  const bpp = channels * (depth / 8);
  const stride = width * bpp;
  const raw = unzlibSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw new Error("PNG data is truncated");
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    unfilterRow(filter, raw, y * (stride + 1) + 1, pixels, y * stride, y > 0 ? (y - 1) * stride : -1, stride, bpp);
  }
  const data = new Uint8Array(width * height * 4);
  if (depth === 8 && colorType === 6) return { width, height, data: pixels };
  if (depth === 8 && colorType === 2) {
    for (let src = 0, dst = 0; src < pixels.length; src += 3, dst += 4) {
      data[dst] = pixels[src];
      data[dst + 1] = pixels[src + 1];
      data[dst + 2] = pixels[src + 2];
      data[dst + 3] = 255;
    }
    return { width, height, data };
  }
  const step = depth / 8;
  for (let index = 0; index < width * height; index += 1) {
    const at = index * bpp;
    const sample = (channel: number): number => pixels[at + channel * step];
    let r: number;
    let g: number;
    let b: number;
    let alpha = 255;
    if (colorType === 0 || colorType === 4) {
      r = g = b = sample(0);
      if (colorType === 4) alpha = sample(1);
    } else if (colorType === 3) {
      const entry = pixels[at];
      r = palette?.[entry * 3] ?? 0;
      g = palette?.[entry * 3 + 1] ?? 0;
      b = palette?.[entry * 3 + 2] ?? 0;
      if (transparency && entry < transparency.length) alpha = transparency[entry];
    } else {
      r = sample(0);
      g = sample(1);
      b = sample(2);
      if (colorType === 6) alpha = sample(3);
    }
    data[index * 4] = r;
    data[index * 4 + 1] = g;
    data[index * 4 + 2] = b;
    data[index * 4 + 3] = alpha;
  }
  return { width, height, data };
}

function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), Buffer.from(body)])), 0);
  return Buffer.concat([head, Buffer.from(body), crc]);
}

/** Encode as 8-bit RGB (or RGBA when any pixel is not opaque) with per-row filter choice. */
export function encodePng(image: RgbaImage, level: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 6): Buffer {
  const { width, height, data } = image;
  let alpha = false;
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] !== 255) {
      alpha = true;
      break;
    }
  }
  const bpp = alpha ? 4 : 3;
  const stride = width * bpp;
  const rows = new Uint8Array((stride + 1) * height);
  let previous = new Uint8Array(stride);
  let current = new Uint8Array(stride);
  const candidate = new Uint8Array(stride);
  const best = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = (y * width + x) * 4;
      const dst = x * bpp;
      current[dst] = data[src];
      current[dst + 1] = data[src + 1];
      current[dst + 2] = data[src + 2];
      if (alpha) current[dst + 3] = data[src + 3];
    }
    let bestFilter = 0;
    let bestScore = Infinity;
    for (let filter = 0; filter <= 4; filter += 1) {
      let score = 0;
      for (let x = 0; x < stride; x += 1) {
        const a = x >= bpp ? current[x - bpp] : 0;
        const b = y > 0 ? previous[x] : 0;
        const c = x >= bpp && y > 0 ? previous[x - bpp] : 0;
        const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const value = (current[x] - predictor) & 0xff;
        candidate[x] = value;
        score += value < 128 ? value : 256 - value;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = filter;
        best.set(candidate);
      }
    }
    rows[y * (stride + 1)] = bestFilter;
    rows.set(best, y * (stride + 1) + 1);
    [previous, current] = [current, previous];
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = alpha ? 6 : 2;
  return Buffer.concat([PNG_SIGNATURE, chunk("IHDR", header), chunk("IDAT", zlibSync(rows, { level })), chunk("IEND", new Uint8Array(0))]);
}

export function decodeJpeg(buffer: Buffer): RgbaImage {
  const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

export function encodeJpeg(image: RgbaImage, quality = 95): Buffer {
  return Buffer.from(jpeg.encode({ width: image.width, height: image.height, data: Buffer.from(image.data) }, quality).data);
}

export function decodeImage(buffer: Buffer): RgbaImage {
  if (isPng(buffer)) return decodePng(buffer);
  if (isJpeg(buffer)) return decodeJpeg(buffer);
  throw new Error("only PNG and JPEG images can be cropped");
}

/** The largest centered rectangle with the ratio `rw:rh`. */
export function cropBox(width: number, height: number, rw: number, rh: number): { x: number; y: number; width: number; height: number } {
  let cropWidth = width;
  let cropHeight = Math.round((width * rh) / rw);
  if (cropHeight > height) {
    cropHeight = height;
    cropWidth = Math.round((height * rw) / rh);
  }
  return { x: Math.floor((width - cropWidth) / 2), y: Math.floor((height - cropHeight) / 2), width: cropWidth, height: cropHeight };
}

export function crop(image: RgbaImage, box: { x: number; y: number; width: number; height: number }): RgbaImage {
  const data = new Uint8Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) {
    const from = ((box.y + y) * image.width + box.x) * 4;
    data.set(image.data.subarray(from, from + box.width * 4), y * box.width * 4);
  }
  return { width: box.width, height: box.height, data };
}

/**
 * Cut an image to `rw:rh` (centered) and encode it as JPEG (quality 92, lower
 * only if needed to stay under `maxBytes`). A gouache-style 2560×1536 cover
 * is ~0.5–1.5 MB as JPEG versus 5–8 MB as PNG, which keeps packs small.
 */
export function cropToRatio(
  buffer: Buffer,
  rw: number,
  rh: number,
  maxBytes: number,
): { buffer: Buffer; width: number; height: number; sourceWidth: number; sourceHeight: number; cropped: boolean } {
  const image = decodeImage(buffer);
  const box = cropBox(image.width, image.height, rw, rh);
  const exact = box.width === image.width && box.height === image.height;
  const cut = exact ? image : crop(image, box);
  for (const quality of [92, 88, 82, 75]) {
    const jpg = encodeJpeg(cut, quality);
    if (jpg.length <= maxBytes) {
      return { buffer: jpg, width: cut.width, height: cut.height, sourceWidth: image.width, sourceHeight: image.height, cropped: !exact };
    }
  }
  throw new Error("the cropped cover is still too large");
}
