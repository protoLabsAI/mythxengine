import { randomBytes } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import type { NativeControlStatus } from "../../lib/native-control";

const absolutePath = z.string().min(1).max(4096).refine(isAbsolute);
// Explicit host-owned environment, not process.env. No launch capabilities,
// pairing codes, API credentials or arbitrary browser-selected variables.
const EnvironmentSchema = z
  .object({
    HOME: z.string().max(4096).optional(),
    PATH: z.string().max(8192).optional(),
    TMPDIR: z.string().max(4096).optional(),
    LANG: z.string().max(256).optional(),
    LC_ALL: z.string().max(256).optional(),
    TZ: z.string().max(256).optional(),
    CODEX_HOME: z.string().max(4096).optional(),
    CLAUDE_CONFIG_DIR: z.string().max(4096).optional(),
  })
  .strict();
const HostRuntimeSchema = z
  .object({
    // Issued by a future trusted canonical-profile resolver, never by the browser.
    profileKey: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
    provider: z.enum(["claude-cli", "codex"]),
    executable: absolutePath,
    cwd: absolutePath,
    env: EnvironmentSchema,
  })
  .strict();
type HostRuntime = z.infer<typeof HostRuntimeSchema>;
const opaqueId = () => randomBytes(24).toString("base64url");

/** No discovery, filesystem reads, account calls or execution. Production starts
 * empty. Registration is host-only and does not establish launch admission. */
export function createNativeRuntimeRegistry(launchId: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(launchId)) throw new Error("Invalid native launch");
  const records = new Map<string, Readonly<HostRuntime & { profileId: string }>>();
  const identities = new Map<string, string>();
  let active = true;
  return {
    register(input: HostRuntime): string {
      if (!active) throw new Error("Native registry unavailable");
      const parsed = HostRuntimeSchema.safeParse(input);
      if (!parsed.success) throw new Error("Invalid host runtime");
      const identity = `${parsed.data.provider}:${parsed.data.profileKey}`;
      const existing = identities.get(identity);
      if (existing) {
        const record = records.get(existing)!;
        const { profileId: _profileId, ...configuration } = record;
        if (JSON.stringify(configuration) !== JSON.stringify(parsed.data))
          throw new Error("Native profile identity changed");
        return existing;
      }
      if (records.size >= 32) throw new Error("Native registry unavailable");
      const runtimeId = opaqueId();
      records.set(
        runtimeId,
        Object.freeze({
          ...parsed.data,
          env: Object.freeze(parsed.data.env),
          profileId: opaqueId(),
        })
      );
      identities.set(identity, runtimeId);
      return runtimeId;
    },
    resolve(runtimeId: string) {
      return active ? records.get(runtimeId) : undefined;
    },
    status(): NativeControlStatus {
      if (!active) throw new Error("Native registry unavailable");
      return {
        launchId,
        nativeExecution: "disabled",
        runtimes: Array.from(records, ([runtimeId, value]) => ({
          runtimeId,
          profileId: value.profileId,
          provider: value.provider,
          availability: "unsupported",
        })),
      };
    },
    revoke() {
      active = false;
      records.clear();
      identities.clear();
    },
  };
}
