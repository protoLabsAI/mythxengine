"use client";

/**
 * Add/Edit Connection modal — three-kind form for creating or editing a
 * user-managed LLM provider connection. Hits POST /api/config/llm/fetch-models
 * to populate availableModels + capability hints; saves via the parent's
 * onSubmit which appends/replaces in the connections array (server-sync
 * is handled by SettingsContext).
 */

import * as React from "react";
import { PixelDialog } from "@mythxengine/glyphkit/motion";
import type {
  Connection,
  ConnectionKind,
  ModelCapability,
  OAuthSource,
} from "@mythxengine/agents/config";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { CONNECTION_PRESETS, CUSTOM_PRESET_ID, findPreset } from "./connection-presets";

const KIND_OPTIONS: Array<{ value: ConnectionKind; label: string; hint: string }> = [
  {
    value: "anthropic",
    label: "Anthropic (API key)",
    hint: "Direct calls to api.anthropic.com or a compatible mirror.",
  },
  {
    value: "anthropic-oauth",
    label: "Claude Code OAuth",
    hint: "Use credentials from the Claude CLI / macOS Keychain — no API key.",
  },
  {
    value: "openai-compatible",
    label: "OpenAI-compatible (gateway)",
    hint: "Protolabs gateway, Groq, Ollama, vLLM, LM Studio, etc.",
  },
];

// Order matters — the inline editor renders checkboxes in this sequence.
// Mirrors the ModelCapabilitySchema enum but kept as a plain const so the
// UI doesn't have to introspect the zod schema at render time.
const ALL_CAPABILITIES: ModelCapability[] = [
  "text",
  "vision",
  "function_calling",
  "reasoning",
  "embedding",
  "image_generation",
];

const OAUTH_SOURCE_OPTIONS: Array<{ value: OAuthSource | ""; label: string }> = [
  { value: "", label: "Auto-detect (Claude CLI → Keychain)" },
  { value: "claude-cli", label: "Claude CLI credentials file" },
  { value: "keychain", label: "macOS Keychain" },
];

type FetchState =
  | { status: "idle" }
  | { status: "fetching" }
  | {
      status: "ok";
      models: string[];
      capabilities: Record<string, ModelCapability[]>;
      // The base URL the SDK should hit. For openai-compatible this can
      // differ from the user's input — discovery may have succeeded at
      // `${input}/v1/models` so the SDK base must be `${input}/v1`,
      // not the bare host.
      resolvedBaseUrl?: string;
    }
  | { status: "error"; message: string };

export interface AddConnectionModalProps {
  open: boolean;
  onClose: () => void;
  /** When provided, renders in edit mode (id and builtin flag are preserved). */
  editing?: Connection | null;
  /** Called with the full Connection object when the user clicks Save. */
  onSubmit: (connection: Connection) => void;
}

export function AddConnectionModal({ open, onClose, editing, onSubmit }: AddConnectionModalProps) {
  const [kind, setKind] = React.useState<ConnectionKind>("anthropic");
  const [name, setName] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [oauthSource, setOauthSource] = React.useState<OAuthSource | "">("");
  const [showKey, setShowKey] = React.useState(false);
  const [fetch, setFetch] = React.useState<FetchState>({ status: "idle" });
  // Schema-allowed indirection for credentials. We don't expose this in the
  // form (no secret-store UI in v1), but if the user opens an existing
  // ref-backed connection and clicks Save we must round-trip the value
  // instead of silently stripping it.
  const [editingApiKeyRef, setEditingApiKeyRef] = React.useState<string | undefined>(undefined);
  // Selected preset id (or "custom" for fresh form). Presets are an
  // add-time convenience only — once a connection is saved we don't
  // remember which preset spawned it, so edit mode hides the dropdown.
  const [presetId, setPresetId] = React.useState<string>(CUSTOM_PRESET_ID);
  // The effective per-model capability map we'll save. Seeded from the
  // auto-detect regex on fetch (and from `editing.modelCapabilities` in
  // edit mode), then mutated by the inline checkbox grid the user can
  // pop open per row. Saving persists this verbatim — auto-detect output
  // is a starting point, not a permanent classification.
  const [modelCaps, setModelCaps] = React.useState<Record<string, ModelCapability[]>>({});
  // Which model row is showing its capability checkboxes. `null` = none
  // expanded. Only one at a time; clicking another collapses the prior.
  const [expandedCapsRow, setExpandedCapsRow] = React.useState<string | null>(null);
  // Fingerprint of the inputs that were live during the last successful
  // `fetch`. If any provider-defining field changes after a successful
  // fetch, the live fingerprint diverges from this and Save re-locks —
  // we don't want users saving a connection whose credentials were never
  // validated against the new endpoint.
  const [fetchedFingerprint, setFetchedFingerprint] = React.useState<string | null>(null);

  const fingerprint = React.useMemo(
    () => `${kind}::${baseUrl.trim()}::${apiKey.trim()}::${oauthSource}`,
    [kind, baseUrl, apiKey, oauthSource]
  );

  // Reset form whenever the modal opens (or `editing` flips between values).
  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      setKind(editing.kind);
      setName(editing.name);
      setBaseUrl(editing.baseUrl ?? "");
      setApiKey("apiKey" in editing && editing.apiKey ? editing.apiKey : "");
      setOauthSource(
        editing.kind === "anthropic-oauth" && editing.oauthSource ? editing.oauthSource : ""
      );
      setEditingApiKeyRef(
        "apiKeyRef" in editing && editing.apiKeyRef ? editing.apiKeyRef : undefined
      );
      setFetch(
        editing.availableModels.length > 0
          ? {
              status: "ok",
              models: editing.availableModels,
              capabilities: editing.modelCapabilities ?? {},
            }
          : { status: "idle" }
      );
      setModelCaps(editing.modelCapabilities ?? {});
      setExpandedCapsRow(null);
      // When opening in edit mode, the existing connection's inputs match
      // its previously-validated state — bless this fingerprint so Save
      // is enabled without forcing a re-fetch.
      setFetchedFingerprint(
        editing.availableModels.length > 0
          ? `${editing.kind}::${editing.baseUrl ?? ""}::${"apiKey" in editing && editing.apiKey ? editing.apiKey : ""}::${editing.kind === "anthropic-oauth" ? (editing.oauthSource ?? "") : ""}`
          : null
      );
    } else {
      setKind("anthropic");
      setName("");
      setBaseUrl("");
      setApiKey("");
      setOauthSource("");
      setFetch({ status: "idle" });
      setFetchedFingerprint(null);
      setEditingApiKeyRef(undefined);
      setPresetId(CUSTOM_PRESET_ID);
      setModelCaps({});
      setExpandedCapsRow(null);
    }
    setShowKey(false);
  }, [open, editing]);

  // Apply a preset's seed values to the form. "Custom" clears back to the
  // empty-form defaults. We don't seed the apiKey — provider-specific keys
  // are user-supplied. Re-applying after the user typed in the form WILL
  // overwrite their input (intentional: the dropdown is the user's "I want
  // a clean Groq config" gesture, not a passive hint).
  const applyPreset = React.useCallback((id: string) => {
    setPresetId(id);
    if (id === CUSTOM_PRESET_ID) {
      setKind("anthropic");
      setName("");
      setBaseUrl("");
      setOauthSource("");
      setFetch({ status: "idle" });
      setFetchedFingerprint(null);
      setModelCaps({});
      setExpandedCapsRow(null);
      return;
    }
    const preset = findPreset(id);
    if (!preset) return;
    setKind(preset.kind);
    setName(preset.defaultName);
    setBaseUrl(preset.baseUrl ?? "");
    setOauthSource(preset.oauthSource ?? "");
    // Changing kind/baseUrl invalidates any prior fetch result.
    setFetch({ status: "idle" });
    setFetchedFingerprint(null);
    setModelCaps({});
    setExpandedCapsRow(null);
  }, []);

  // Toggle one capability flag for one model. Empty arrays still get a
  // map entry so "user explicitly cleared all caps for this model" is
  // distinguishable from "auto-detect found nothing" — both serialize
  // the same to the Connection but the override path makes intent clear.
  const toggleCap = React.useCallback((modelId: string, cap: ModelCapability) => {
    setModelCaps((prev) => {
      const current = prev[modelId] ?? [];
      const next = current.includes(cap) ? current.filter((c) => c !== cap) : [...current, cap];
      return { ...prev, [modelId]: next };
    });
  }, []);

  // The set of fields a user must fill in before "Test & fetch" is meaningful.
  const canFetch = React.useMemo(() => {
    if (kind === "anthropic") return apiKey.trim().length > 0;
    if (kind === "anthropic-oauth") return true; // OAuth resolves server-side
    return baseUrl.trim().length > 0; // openai-compatible needs URL; key optional
  }, [kind, apiKey, baseUrl]);

  // Save is enabled only after a successful model-list fetch AND the form
  // hasn't drifted since that fetch. Without the fingerprint check, the user
  // could fetch with one apiKey, swap to a different one, and save the
  // never-validated combo — the resolver would later fail at use-time on
  // the saved connection.
  const canSave =
    name.trim().length > 0 &&
    fetch.status === "ok" &&
    fetch.models.length > 0 &&
    (kind !== "openai-compatible" || baseUrl.trim().length > 0) &&
    fetchedFingerprint === fingerprint;

  const handleFetch = async () => {
    setFetch({ status: "fetching" });
    try {
      const body: Record<string, unknown> = { kind };
      if (kind === "anthropic" || kind === "openai-compatible") {
        if (apiKey.trim()) body.apiKey = apiKey.trim();
      }
      if (kind === "openai-compatible" || kind === "anthropic") {
        if (baseUrl.trim()) body.baseUrl = baseUrl.trim();
      }
      if (kind === "anthropic-oauth" && oauthSource) {
        body.oauthSource = oauthSource;
      }
      const res = await window.fetch("/api/config/llm/fetch-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as
        | {
            models: string[];
            capabilities: Record<string, ModelCapability[]>;
            resolvedBaseUrl?: string;
          }
        | { error: string };
      if (!res.ok || "error" in data) {
        setFetch({
          status: "error",
          message: "error" in data ? data.error : `HTTP ${res.status}`,
        });
        setFetchedFingerprint(null);
        return;
      }
      setFetch({
        status: "ok",
        models: data.models,
        capabilities: data.capabilities,
        resolvedBaseUrl: data.resolvedBaseUrl,
      });
      // Seed the editable capabilities from auto-detect on a fresh fetch so
      // the user sees and can adjust the classification before saving.
      // Re-fetching always resets — auto-detect is the new starting point.
      setModelCaps(data.capabilities ?? {});
      setExpandedCapsRow(null);
      setFetchedFingerprint(fingerprint);
    } catch (err) {
      setFetch({
        status: "error",
        message: err instanceof Error ? err.message : "Unknown error",
      });
      setFetchedFingerprint(null);
    }
  };

  const handleSave = () => {
    if (!canSave || fetch.status !== "ok") return;
    const id = editing?.id ?? crypto.randomUUID();
    const builtin = editing?.builtin ?? false;
    const enabled = editing?.enabled ?? true;
    const trimmedBase = baseUrl.trim() || undefined;
    const trimmedKey = apiKey.trim() || undefined;
    // Schema docs: apiKeyRef is "ignored if apiKey is set", so a plaintext
    // entry takes precedence and we drop the ref. With no plaintext entry,
    // round-trip the editing value so opening + saving a ref-backed
    // connection doesn't silently strip its credential.
    const preservedApiKeyRef = trimmedKey ? undefined : editingApiKeyRef;

    let connection: Connection;
    if (kind === "anthropic-oauth") {
      connection = {
        id,
        kind: "anthropic-oauth",
        name: name.trim(),
        baseUrl: trimmedBase,
        oauthSource: oauthSource || undefined,
        availableModels: fetch.models,
        modelCapabilities: modelCaps,
        enabled,
        ...(builtin ? { builtin } : {}),
      };
    } else if (kind === "openai-compatible") {
      // baseUrl required for this kind; canSave gates this.
      // Prefer the resolver's `resolvedBaseUrl` over the user's raw input —
      // discovery may have auto-fixed e.g. `https://gateway.example` →
      // `https://gateway.example/v1`. Saving the bare host would route
      // inference to `/chat/completions` instead of `/v1/chat/completions`.
      const persistedBase = fetch.resolvedBaseUrl ?? trimmedBase ?? "";
      connection = {
        id,
        kind: "openai-compatible",
        name: name.trim(),
        baseUrl: persistedBase,
        apiKey: trimmedKey,
        ...(preservedApiKeyRef ? { apiKeyRef: preservedApiKeyRef } : {}),
        availableModels: fetch.models,
        modelCapabilities: modelCaps,
        enabled,
        ...(builtin ? { builtin } : {}),
      };
    } else {
      connection = {
        id,
        kind: "anthropic",
        name: name.trim(),
        baseUrl: trimmedBase,
        apiKey: trimmedKey,
        ...(preservedApiKeyRef ? { apiKeyRef: preservedApiKeyRef } : {}),
        availableModels: fetch.models,
        modelCapabilities: modelCaps,
        enabled,
        ...(builtin ? { builtin } : {}),
      };
    }

    onSubmit(connection);
    onClose();
  };

  return (
    <PixelDialog
      open={open}
      onClose={onClose}
      aria-label={editing ? "Edit connection" : "Add connection"}
      variant="scale"
      showOverlay={true}
      closeOnOverlayClick={false}
      className={cn("top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", "w-full max-w-md mx-4")}
    >
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
        <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30">
          <h3 className="text-center font-pixel text-[length:var(--typo-title)] uppercase tracking-wider">
            {editing ? "Edit Connection" : "Add Connection"}
          </h3>
        </div>

        <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">
          {!editing && (
            <div className="space-y-1">
              <Label className="font-pixel text-[length:var(--typo-label)] uppercase">Preset</Label>
              <Select
                variant="pixel"
                value={presetId}
                onChange={(e) => applyPreset(e.target.value)}
              >
                <option value={CUSTOM_PRESET_ID}>Custom (start blank)</option>
                {CONNECTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
              <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                {presetId === CUSTOM_PRESET_ID
                  ? "Configure each field manually."
                  : (findPreset(presetId)?.hint ?? "")}
              </p>
            </div>
          )}

          <div className="space-y-1">
            <Label className="font-pixel text-[length:var(--typo-label)] uppercase">Kind</Label>
            <Select
              variant="pixel"
              value={kind}
              onChange={(e) => setKind(e.target.value as ConnectionKind)}
              disabled={!!editing}
            >
              {KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              {KIND_OPTIONS.find((o) => o.value === kind)?.hint}
            </p>
          </div>

          <div className="space-y-1">
            <Label className="font-pixel text-[length:var(--typo-label)] uppercase">Name</Label>
            <Input
              variant="pixel"
              placeholder="e.g. My Anthropic"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {(kind === "anthropic" || kind === "openai-compatible") && (
            <div className="space-y-1">
              <Label className="font-pixel text-[length:var(--typo-label)] uppercase">
                Base URL{kind === "openai-compatible" ? " (required)" : " (optional)"}
              </Label>
              <Input
                variant="pixel"
                placeholder={
                  kind === "openai-compatible"
                    ? "https://api.proto-labs.ai/v1"
                    : "https://api.anthropic.com"
                }
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          )}

          {(kind === "anthropic" || kind === "openai-compatible") && (
            <div className="space-y-1">
              <Label className="font-pixel text-[length:var(--typo-label)] uppercase">
                API Key
              </Label>
              <div className="flex items-center gap-1">
                <Input
                  variant="pixel"
                  type={showKey ? "text" : "password"}
                  placeholder="sk-…"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  pixelFont
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                >
                  {showKey ? "Hide" : "Show"}
                </Button>
              </div>
            </div>
          )}

          {kind === "anthropic-oauth" && (
            <div className="space-y-1">
              <Label className="font-pixel text-[length:var(--typo-label)] uppercase">
                OAuth Source
              </Label>
              <Select
                variant="pixel"
                value={oauthSource}
                onChange={(e) => setOauthSource(e.target.value as OAuthSource | "")}
              >
                {OAUTH_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Fetch models */}
          <div className="space-y-2 pt-2 border-t border-[var(--foreground-muted)]/20">
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="default"
                size="sm"
                pixelFont
                type="button"
                onClick={handleFetch}
                disabled={!canFetch || fetch.status === "fetching"}
              >
                {fetch.status === "fetching" ? "Fetching…" : "Test & fetch models"}
              </Button>
              {fetch.status === "ok" && (
                <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                  {fetch.models.length} model{fetch.models.length === 1 ? "" : "s"} found
                </span>
              )}
            </div>

            {fetch.status === "error" && (
              <p className="text-[length:var(--typo-label)] text-red-400 font-pixel break-words">
                ✕ {fetch.message}
              </p>
            )}

            {fetch.status === "ok" && fetch.models.length > 0 && (
              <ul className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] max-h-40 overflow-y-auto border border-[var(--foreground-muted)]/20 p-2 space-y-0.5">
                {fetch.models.slice(0, 20).map((m) => {
                  const caps = modelCaps[m] ?? [];
                  const isExpanded = expandedCapsRow === m;
                  return (
                    <li key={m}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate flex-1">• {m}</span>
                        <button
                          type="button"
                          onClick={() => setExpandedCapsRow(isExpanded ? null : m)}
                          aria-expanded={isExpanded}
                          aria-label={`Edit capabilities for ${m}`}
                          className="text-[10px] opacity-60 hover:opacity-100 underline shrink-0"
                        >
                          [{caps.length > 0 ? caps.join(", ") : "no caps"}]
                        </button>
                      </div>
                      {isExpanded && (
                        <div
                          // Inline checkbox grid for the per-model capability
                          // overrides. Auto-detect is a heuristic; this is the
                          // escape hatch for the cases it gets wrong.
                          className="pl-3 pt-1 pb-1 grid grid-cols-2 gap-x-2 gap-y-0.5"
                        >
                          {ALL_CAPABILITIES.map((cap) => (
                            <label
                              key={cap}
                              className="flex items-center gap-1 cursor-pointer text-[var(--foreground)]"
                            >
                              <input
                                type="checkbox"
                                checked={caps.includes(cap)}
                                onChange={() => toggleCap(m, cap)}
                                aria-label={`${cap} for ${m}`}
                              />
                              <span>{cap}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
                {fetch.models.length > 20 && (
                  <li className="opacity-60">…and {fetch.models.length - 20} more</li>
                )}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t-2 border-[var(--foreground-muted)]/30 flex items-center justify-end gap-2 bg-[var(--background)]/50">
          <Button variant="secondary" size="sm" pixelFont onClick={onClose}>
            Cancel
          </Button>
          <Button variant="default" size="sm" pixelFont disabled={!canSave} onClick={handleSave}>
            {editing ? "Save" : "Add"}
          </Button>
        </div>
      </div>
    </PixelDialog>
  );
}
