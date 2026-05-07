/**
 * @mythxengine/training-export
 *
 * Programmatic API for the training-data export pipeline.
 * For CLI usage run: mythx-training --help
 */

export { runExport, type ExportOptions } from "./export.js";
export { runShape, type ShapeOptions, type ShapeFormat } from "./shape.js";
export { shapeOpenAISFT, shapeOpenAISFTStream } from "./shapers/openai-sft.js";
export { shapeDPOPairs, shapeDPOPairsStream } from "./shapers/dpo-pairs.js";
export type { TurnRecord, RawJsonlLine, OpenAISFTLine, DPOPairLine } from "./types.js";
