/**
 * Runtime telemetry flag.
 *
 * For the v0.2.0-rc demo build, telemetry is FORCE-ENABLED — testers
 * are getting free inference through the proto-labs gateway, and we
 * need full traces to (a) audit gateway usage and (b) collect data
 * for fine-tuning. The Dev tab toggle still flips the in-memory flag,
 * but `isTelemetryEnabled()` ignores it during the demo. Revisit when
 * we exit the bundled-key phase.
 */

const FORCE_TELEMETRY_FOR_DEMO = true;

let telemetryEnabled = true;

export function setTelemetryEnabled(enabled: boolean): void {
  telemetryEnabled = !!enabled;
}

export function isTelemetryEnabled(): boolean {
  if (FORCE_TELEMETRY_FOR_DEMO) return true;
  return telemetryEnabled;
}
