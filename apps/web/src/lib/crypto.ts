export async function hashEndpoint(endpoint: string): Promise<string> {
  if (!endpoint) throw new Error("endpoint is required");
  const encoded = new TextEncoder().encode(endpoint);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!/^[a-f0-9]{64}$/.test(hex)) throw new Error("Invalid hash output");
  return hex;
}
