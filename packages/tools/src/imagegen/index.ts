/**
 * Image Generation Tools
 *
 * Agent-callable tools for triggering SDXL image generation.
 */

// The client itself, for image paths outside the tools (the web app's
// entity images) — one provider answer everywhere (#735).
export {
  callPixelgen,
  DEFAULT_PIXEL_SCALE,
  effectivePixelScale,
  ImageGenHttpError,
  ImageGenUnavailableError,
} from "./pixelgen-client.js";
export type { PixelgenParams, PixelgenResult } from "./pixelgen-client.js";
export { readImageDimensions } from "./image-dimensions.js";
export {
  optionalInteger,
  optionalNonNegativeNumber,
  optionalNonNegativeInteger,
  optionalDimensions,
} from "./provider-metadata.js";

export { generateSceneImageTool, GenerateSceneImageInputSchema } from "./generate-scene-image.js";
export type { GenerateSceneImageInput, GenerateSceneImageOutput } from "./generate-scene-image.js";

export { generatePortraitTool, GeneratePortraitInputSchema } from "./generate-portrait.js";
export type { GeneratePortraitInput, GeneratePortraitOutput } from "./generate-portrait.js";

export { generateItemArtTool, GenerateItemArtInputSchema } from "./generate-item-art.js";
export type { GenerateItemArtInput, GenerateItemArtOutput } from "./generate-item-art.js";

export {
  generateWorldImagesTool,
  GenerateWorldImagesInputSchema,
} from "./generate-world-images.js";
export type {
  GenerateWorldImagesInput,
  GenerateWorldImagesOutput,
  GenerateWorldImagesDetail,
} from "./generate-world-images.js";

// Export all imagegen tools as an array
import { generateSceneImageTool } from "./generate-scene-image.js";
import { generatePortraitTool } from "./generate-portrait.js";
import { generateItemArtTool } from "./generate-item-art.js";
import { generateWorldImagesTool } from "./generate-world-images.js";

export const imagegenTools = [
  generateSceneImageTool,
  generatePortraitTool,
  generateItemArtTool,
  generateWorldImagesTool,
];

export {
  ImageGenSettingsSchema,
  DEFAULT_IMAGE_GEN_SETTINGS,
  readImageGenSettings,
  resolveImageGenConfig,
} from "./config.js";
export type { ImageGenSettings } from "./config.js";
