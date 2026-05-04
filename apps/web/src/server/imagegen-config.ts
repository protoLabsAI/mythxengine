export interface RuntimeImageGenConfig {
  pixelgenUrl: string;
  steps: number;
  cfgScale: number;
  quality: string;
  pixelCleanup: boolean;
  upscaleFactor: number;
}

const DEFAULTS: RuntimeImageGenConfig = {
  pixelgenUrl: process.env.PIXELGEN_URL || "http://ava:7863",
  steps: 4,
  cfgScale: 1.5,
  quality: "lightning",
  pixelCleanup: true,
  upscaleFactor: 4,
};

let runtimeConfig: RuntimeImageGenConfig = { ...DEFAULTS };

export function setRuntimeImageGenConfig(config: Partial<RuntimeImageGenConfig>): void {
  runtimeConfig = { ...runtimeConfig, ...config };
}

export function getRuntimeImageGenConfig(): RuntimeImageGenConfig {
  return { ...runtimeConfig };
}
