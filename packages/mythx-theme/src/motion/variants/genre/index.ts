// Fantasy/Kingdom Quest variants
export {
  chestOpenVariants,
  sparkleVariants,
  magicCastVariants,
  scrollVariants,
  swordSwingVariants,
  shieldBlockVariants,
  potionBubbleVariants,
  levelUpVariants,
  fantasyVariantPresets,
  type FantasyVariantPreset,
} from "./fantasy.js";

// Sci-Fi/Neon Terminal variants
export {
  hologramVariants,
  terminalScanVariants,
  powerUpVariants,
  dataStreamVariants,
  neonPulseVariants,
  circuitTraceVariants,
  radarSweepVariants,
  energyShieldVariants,
  scifiVariantPresets,
  type SciFiVariantPreset,
} from "./scifi.js";

// Paranoia/Alpha Complex variants
export {
  computerEyeVariants,
  violationShakeVariants,
  clearanceGlowVariants,
  formSubmitVariants,
  surveillanceVariants,
  terminationVariants,
  happinessVariants,
  paranoiaVariantPresets,
  type ParanoiaVariantPreset,
} from "./paranoia.js";

// Horror/Shadow Realm variants
export {
  bloodDripVariants,
  shadowCreepVariants,
  heartbeatVariants,
  flickerVariants,
  creepyEyeVariants,
  mistVariants,
  decayVariants,
  jumpScareVariants,
  horrorVariantPresets,
  type HorrorVariantPreset,
} from "./horror.js";

// Dungeon/Deep Dungeon variants
export {
  torchGlowVariants,
  stoneRumbleVariants,
  lootDropVariants,
  doorSlideVariants,
  trapTriggerVariants,
  treasureGlowVariants,
  monsterSpawnVariants,
  ceilingDripVariants,
  dungeonVariantPresets,
  type DungeonVariantPreset,
} from "./dungeon.js";

/**
 * All genre variant presets combined
 */
export const genreVariantPresets = {
  fantasy: "fantasyVariantPresets",
  scifi: "scifiVariantPresets",
  paranoia: "paranoiaVariantPresets",
  horror: "horrorVariantPresets",
  dungeon: "dungeonVariantPresets",
} as const;

export type GenreVariant = keyof typeof genreVariantPresets;
