/** Parse an optional integer provider header without inventing a fallback value. */
export function optionalInteger(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Parse an optional finite, non-negative numeric provider header. */
export function optionalNonNegativeNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

/** Parse an optional non-negative integer provider header. */
export function optionalNonNegativeInteger(value: string | null): number | undefined {
  const parsed = optionalInteger(value);
  return parsed !== null && parsed >= 0 ? parsed : undefined;
}

/** Parse a WIDTHxHEIGHT provider header when both dimensions are positive. */
export function optionalDimensions(value: string | null) {
  const match = value?.match(/^(\d+)x(\d+)$/);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : undefined;
}
