/**
 * Runtime telemetry flag — controlled by the user from Settings →
 * Dev → Telemetry. Default ON for the desktop demo build. The
 * Langfuse OTel span filter consults this flag and rejects every
 * span when it's off, which means a user can opt out without
 * restarting the sidecar.
 *
 * The flag lives in process memory only — on launch we trust the
 * client to re-sync from localStorage, same pattern the LLM
 * credentials use.
 */

let telemetryEnabled = true;

export function setTelemetryEnabled(enabled: boolean): void {
  telemetryEnabled = !!enabled;
}

export function isTelemetryEnabled(): boolean {
  return telemetryEnabled;
}
