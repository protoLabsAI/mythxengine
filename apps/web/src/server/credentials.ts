/**
 * Runtime credential store — populated from user settings at startup and on save.
 * Survives for the lifetime of the server process; cleared on restart (user
 * re-syncs from localStorage on next page load).
 */

let runtimeApiKey: string | null = null;
let runtimeModel: string | null = null;
let runtimeBaseUrl: string | null = null;

export function setRuntimeCredentials(apiKey: string, model?: string, baseUrl?: string): void {
  runtimeApiKey = apiKey || null;
  runtimeModel = model || null;
  runtimeBaseUrl = baseUrl || null;
}

export function getRuntimeApiKey(): string | null {
  return runtimeApiKey;
}

export function getRuntimeModel(): string | null {
  return runtimeModel;
}

export function getRuntimeBaseUrl(): string | null {
  return runtimeBaseUrl;
}
