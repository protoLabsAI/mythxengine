import type { ImageDimensions } from "@mythxengine/types";

/**
 * Decode dimensions from image bytes. Provider headers and requested sizes
 * are advisory: cleanup may resize the image before these bytes are returned.
 */
export function readImageDimensions(data: Buffer): ImageDimensions {
  if (
    data.length >= 24 &&
    data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
    data.toString("ascii", 12, 16) === "IHDR"
  ) {
    return dimensions(data.readUInt32BE(16), data.readUInt32BE(20));
  }

  if (
    data.length >= 10 &&
    (data.toString("ascii", 0, 6) === "GIF87a" || data.toString("ascii", 0, 6) === "GIF89a")
  ) {
    return dimensions(data.readUInt16LE(6), data.readUInt16LE(8));
  }

  if (
    data.length >= 30 &&
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.toString("ascii", 8, 12) === "WEBP"
  ) {
    const kind = data.toString("ascii", 12, 16);
    if (kind === "VP8X") {
      // VP8X payload: flags (20), reserved (21..23), width (24..26), height (27..29).
      return dimensions(readUInt24LE(data, 24) + 1, readUInt24LE(data, 27) + 1);
    }
    if (kind === "VP8L" && data[20] === 0x2f) {
      const bits = data.readUInt32LE(21);
      return dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (
      kind === "VP8 " &&
      data.length >= 30 &&
      // VP8 payload starts with a 3-byte frame tag (20..22), followed by
      // the start code (23..25) and little-endian dimensions (26..29).
      data[23] === 0x9d &&
      data[24] === 0x01 &&
      data[25] === 0x2a
    ) {
      return dimensions(data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff);
    }
  }

  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < data.length) {
      if (data[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = data[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9) continue;
      if (offset + 2 > data.length) break;
      const length = data.readUInt16BE(offset);
      if (length < 2 || offset + length > data.length) break;
      if (isJpegStartOfFrame(marker) && length >= 7) {
        return dimensions(data.readUInt16BE(offset + 5), data.readUInt16BE(offset + 3));
      }
      offset += length;
    }
  }

  throw new Error("Image provider returned bytes with an unsupported or malformed image format");
}

function dimensions(width: number, height: number): ImageDimensions {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new Error("Image provider returned invalid output dimensions");
  }
  return { width, height };
}

function readUInt24LE(data: Buffer, offset: number): number {
  return data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16);
}

function isJpegStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}
