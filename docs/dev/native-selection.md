# Native selection policy

`packages/agents/src/native/selection.ts` is an internal, pure policy seam for
[#654](https://github.com/protoLabsAI/mythxengine/issues/654). It does not launch
providers, persist settings, inspect authentication or enable native gameplay.

- Native selections contain a provider, opaque host registry runtime ID and model
  selector. `provider-default` is explicit; no model catalog ordering or hardcoded
  model ID determines the default. Strict schemas reject extra credential, path,
  environment and other fields rather than silently retaining or stripping them.
- Preselection is a suggestion only. One available runtime is suggested; multiple
  runtimes/profiles require a choice. An unavailable saved choice is preserved so
  the caller can explain its status, never silently replaced with another account.
  The host registry supplies one candidate per `(provider, runtimeId)`; reconcile
  duplicate discovery paths there, not as multiple account choices.
- Resolve existing role/tier assignments before calling `resolveTextRoleSelection`.
  Explicit API and native references win over a native default. This helper is not
  yet wired into the API configuration resolver and does not migrate settings.
- Detection returns **available**, never Ready. Host-issued verification evidence
  is scoped to the exact runtime, model selection, configuration revision and
  operation (`text`, `structured`, `tools`). A successful text probe cannot mark
  tools or structured output ready. Failed/signed-out/unsupported current state
  always supersedes earlier successful evidence.

The host registry must change its opaque revision when the executable/path,
runtime version, profile, auth identity/state, effective default model, or
capability policy changes. Revisions must not contain credentials. Verification
timestamps are diagnostic, not an expiry policy. Runtime freshness/expiry checks,
registry implementation and persistence belong to the later launcher/probe slice.

These schemas validate shape, not authority: never trust browser-provided status,
revisions or verification evidence. Parse untrusted configuration at its boundary;
the typed pure functions expect already-validated host values. Readiness for one
operation is not an authorization token or evidence of isolation. Activation still
requires local authorization, a verified capability policy and explicit operator
verification through the real runner; it must not run inference during detection.

Regression tests cover strict inputs, neither/one/both runtimes, unavailable saved
choices, explicit assignment preservation and stale/partial verification. They use
fixtures only and do not access provider accounts. No public package export is
added until a runtime consumer exists.
