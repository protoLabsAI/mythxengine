import { describe, expect, it } from "vitest";
import { readImageDimensions } from "../image-dimensions.js";

// Actual 2x3 files emitted by cwebp: an ordinary lossy VP8 stream and an
// alpha-bearing extended WebP whose canvas is described by a VP8X chunk.
const LOSSY_WEBP = Buffer.from(
  "UklGRmAAAABXRUJQVlA4IFQAAADwAQCdASoCAAMAAUAmJagCdEf/geh2wkgA/Pumn8gW/Wefdj549yfR+BOAWJCTV/89cf8//07r+pv/+pH+f/6d1/U3//7Bx+9bgxXAWMoBubxgAAA=",
  "base64"
);
const EXTENDED_WEBP = Buffer.from(
  "UklGRooAAABXRUJQVlA4WAoAAAAQAAAAAQAAAgAAQUxQSAcAAAAAgP+A/4D/AFZQOCBcAAAAsAIAnQEqAgADAAFAJiWoAnS6ASYDBAPX/A9DthagAPz7pp/IFv1nn3Y+ePcn0fgTgFiQk1f/M5v+Gv2Kp/i//sw/hr9iqf4v//s4H8dfx/LykSKsOUieMaWAAAA=",
  "base64"
);

describe("readImageDimensions", () => {
  it("reads dimensions from PNG, GIF, and JPEG bytes", () => {
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.write("IHDR", 12, "ascii");
    png.writeUInt32BE(320, 16);
    png.writeUInt32BE(180, 20);

    const gif = Buffer.alloc(10);
    gif.write("GIF89a", 0, "ascii");
    gif.writeUInt16LE(160, 6);
    gif.writeUInt16LE(90, 8);

    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x07, 0x08, 0x01, 0x00, 0x02, 0x00]);

    expect(readImageDimensions(png)).toEqual({ width: 320, height: 180 });
    expect(readImageDimensions(gif)).toEqual({ width: 160, height: 90 });
    expect(readImageDimensions(jpeg)).toEqual({ width: 512, height: 256 });
  });

  it("reads real cwebp lossy VP8 and extended VP8X files", () => {
    expect(LOSSY_WEBP.toString("ascii", 12, 16)).toBe("VP8 ");
    expect(EXTENDED_WEBP.toString("ascii", 12, 16)).toBe("VP8X");
    expect(readImageDimensions(LOSSY_WEBP)).toEqual({ width: 2, height: 3 });
    expect(readImageDimensions(EXTENDED_WEBP)).toEqual({ width: 2, height: 3 });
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
