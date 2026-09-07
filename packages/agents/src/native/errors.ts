/** Deliberately excludes provider output, prompts, paths, and credentials. */
export class NativeRuntimeError extends Error {
  constructor(
    readonly code:
      | "configuration"
      | "aborted"
      | "timeout"
      | "output_limit"
      | "protocol"
      | "process"
      | "provider"
      | "incomplete"
  ) {
    super(`Native runtime failed: ${code}`);
    this.name = "NativeRuntimeError";
  }
}
