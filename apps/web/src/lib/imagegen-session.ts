const STANDALONE_IMAGEGEN_SESSION =
  /^imagegen-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createStandaloneImageGenSessionId(): string {
  return `imagegen-${crypto.randomUUID()}`;
}

export function isStandaloneImageGenSessionId(value: string): boolean {
  return STANDALONE_IMAGEGEN_SESSION.test(value);
}
