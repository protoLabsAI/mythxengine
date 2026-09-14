import { describe, expect, it } from "vitest";
import { readImageDimensions } from "../image-dimensions.js";

describe("readImageDimensions", () => {
  it("reads dimensions from PNG, GIF, extended WebP, lossy WebP, and JPEG bytes", () => {
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.write("IHDR", 12, "ascii");
    png.writeUInt32BE(320, 16);
    png.writeUInt32BE(180, 20);

    const gif = Buffer.alloc(10);
    gif.write("GIF89a", 0, "ascii");
    gif.writeUInt16LE(160, 6);
    gif.writeUInt16LE(90, 8);

    const webp = Buffer.alloc(30);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBP", 8, "ascii");
    webp.write("VP8X", 12, "ascii");
    writeUInt24LE(webp, 24, 799);
    writeUInt24LE(webp, 27, 449);

    // A lossy WebP chunk begins at byte 20 with its three-byte frame tag.
    // The VP8 start code follows at 23, then its little-endian dimensions.
    const lossyWebp = Buffer.alloc(30);
    lossyWebp.write("RIFF", 0, "ascii");
    lossyWebp.write("WEBP", 8, "ascii");
    lossyWebp.write("VP8 ", 12, "ascii");
    lossyWebp.set([0, 0, 0, 0x9d, 0x01, 0x2a], 20);
    lossyWebp.writeUInt16LE(640, 26);
    lossyWebp.writeUInt16LE(360, 28);

    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x07, 0x08, 0x01, 0x00, 0x02, 0x00]);

    expect(readImageDimensions(png)).toEqual({ width: 320, height: 180 });
    expect(readImageDimensions(gif)).toEqual({ width: 160, height: 90 });
    expect(readImageDimensions(webp)).toEqual({ width: 800, height: 450 });
    expect(readImageDimensions(lossyWebp)).toEqual({ width: 640, height: 360 });
    expect(readImageDimensions(jpeg)).toEqual({ width: 512, height: 256 });
  });

  it("refuses truncated or unrecognized bytes instead of reporting requested dimensions", () => {
    expect(() => readImageDimensions(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toThrow(
      /unsupported or malformed image format/
    );
    expect(() => readImageDimensions(Buffer.from("not an image"))).toThrow(
      /unsupported or malformed image format/
    );

    const fakePngHeader = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(fakePngHeader);
    fakePngHeader.writeUInt32BE(640, 16);
    fakePngHeader.writeUInt32BE(480, 20);
    expect(() => readImageDimensions(fakePngHeader)).toThrow(
      /unsupported or malformed image format/
    );
  });
});

function writeUInt24LE(buffer: Buffer, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
  buffer[offset + 2] = (value >> 16) & 0xff;
}
