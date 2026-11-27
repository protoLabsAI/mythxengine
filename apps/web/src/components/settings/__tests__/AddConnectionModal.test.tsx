/**
 * Tests for AddConnectionModal — covers the form-fetch-save flow without
 * actually hitting the network (mocks /api/config/llm/fetch-models).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AddConnectionModal } from "../AddConnectionModal";
import type { Connection } from "@mythxengine/agents/config";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const mockFetch = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockReset();
  // Use vi.stubGlobal so unstubAllGlobals() restores everything in afterEach.
  // Object.defineProperty + direct property assignment leaked across test
  // files (vi can't see them to revert).
  if (!globalThis.crypto?.randomUUID) {
    vi.stubGlobal("crypto", {
      ...globalThis.crypto,
      randomUUID: () => "test-uuid-1234",
    } as Crypto);
  }
  // GlyphKit Dialog uses useReducedMotion which reads window.matchMedia. jsdom
  // doesn't ship one — stub a minimal MediaQueryList that always reports
  // "doesn't match" so the dialog mounts cleanly.
  if (typeof window !== "undefined" && !window.matchMedia) {
    vi.stubGlobal(
      "matchMedia",
      (() =>
        ({
          matches: false,
          media: "",
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia
    );
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AddConnectionModal", () => {
  it("defaults the Claude preset to auto-detect when fetching and saving", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "anthropic-oauth" },
    });
    expect(screen.getAllByRole("combobox")[2]).toHaveValue("");
    mockFetch.mockResolvedValueOnce(jsonResponse({ models: ["claude-test"], capabilities: {} }));
    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());
    const request = mockFetch.mock.calls.at(-1)?.[1];
    expect(JSON.parse(request?.body as string)).toEqual({ kind: "anthropic-oauth" });
    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      kind: "anthropic-oauth",
      name: "Claude Code",
    });
    expect(onSubmit.mock.calls[0][0].oauthSource).toBeUndefined();
    expect(JSON.parse(JSON.stringify(onSubmit.mock.calls[0][0]))).not.toHaveProperty("oauthSource");
  });

  it.each(["claude-cli", "keychain"] as const)(
    "preserves an existing explicit OAuth source: %s",
    (oauthSource) => {
      const onSubmit = vi.fn();
      const existing: Connection = {
        id: "explicit-oauth",
        kind: "anthropic-oauth",
        name: "Claude",
        oauthSource,
        availableModels: ["claude-test"],
        enabled: true,
      };
      render(
        <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={onSubmit} />
      );
      expect(screen.getAllByRole("combobox")[1]).toHaveValue(oauthSource);
      fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ oauthSource }));
      expect(mockFetch).not.toHaveBeenCalled();
    }
  );

  it("does not render when closed", () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={false} onClose={() => {}} onSubmit={onSubmit} />);
    expect(screen.queryByText(/add connection/i)).toBeNull();
  });

  it("Save is disabled until a successful fetch returns models", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    // Default kind is anthropic; default form is empty → Save disabled
    const saveBtn = screen.getByRole("button", { name: /^add$/i });
    expect(saveBtn).toBeDisabled();

    // Filling name + key still doesn't enable Save without a fetch
    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "My Test" },
    });
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), {
      target: { value: "sk-test" },
    });
    expect(saveBtn).toBeDisabled();

    // Mock the fetch-models response
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        models: ["claude-opus-4-7", "claude-haiku-4-5"],
        capabilities: { "claude-opus-4-7": ["text", "function_calling"] },
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));

    await waitFor(() => {
      expect(screen.getByText(/2 models found/i)).toBeInTheDocument();
    });
    // Save should now be enabled
    expect(saveBtn).not.toBeDisabled();
  });

  it("submits an anthropic connection with the fetched model list", async () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(<AddConnectionModal open={true} onClose={onClose} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Personal Anthropic" },
    });
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), {
      target: { value: "sk-personal" },
    });

    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        models: ["claude-opus-4-7"],
        capabilities: {},
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());

    // Confirm fetch was called with the right body
    const lastCall = mockFetch.mock.calls.at(-1);
    expect(lastCall?.[0]).toBe("/api/config/llm/fetch-models");
    expect(JSON.parse(lastCall?.[1]?.body as string)).toMatchObject({
      kind: "anthropic",
      apiKey: "sk-personal",
    });

    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0] as Connection;
    expect(submitted.kind).toBe("anthropic");
    expect(submitted.name).toBe("Personal Anthropic");
    if (submitted.kind === "anthropic") {
      expect(submitted.apiKey).toBe("sk-personal");
    }
    expect(submitted.availableModels).toEqual(["claude-opus-4-7"]);
    expect(submitted.enabled).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  it("requires a baseUrl for openai-compatible kind", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    // Switch to openai-compatible kind. In add mode there's a Preset select
    // at index 0; the kind picker is at index 1. The oauth-source select
    // only appears for kind="anthropic-oauth".
    const kindSelect = screen.getAllByRole("combobox")[1];
    fireEvent.change(kindSelect, { target: { value: "openai-compatible" } });

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Gateway" },
    });

    // No baseUrl, no apiKey → fetch button should be disabled
    const fetchBtn = screen.getByRole("button", { name: /test & fetch models/i });
    expect(fetchBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText(/api\.proto-labs/i), {
      target: { value: "https://gateway.example/v1" },
    });
    expect(fetchBtn).not.toBeDisabled();
  });

  it("surfaces upstream errors from the fetch endpoint", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Bad" },
    });
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), {
      target: { value: "sk-wrong" },
    });

    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: "Anthropic /v1/models returned 401" }, 401)
    );

    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));

    await waitFor(() => expect(screen.getByText(/anthropic.*401/i)).toBeInTheDocument());
    // Save remains disabled
    expect(screen.getByRole("button", { name: /^add$/i })).toBeDisabled();
  });

  it("persists resolvedBaseUrl over user input for openai-compatible", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    // Switch to openai-compatible. Preset is index 0; kind is index 1.
    const kindSelect = screen.getAllByRole("combobox")[1];
    fireEvent.change(kindSelect, { target: { value: "openai-compatible" } });

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Gateway" },
    });
    // User pastes the bare host — discovery will succeed at /v1/models so
    // the saved baseUrl should be promoted to host + /v1.
    fireEvent.change(screen.getByPlaceholderText(/api\.proto-labs/i), {
      target: { value: "https://gateway.example" },
    });
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), {
      target: { value: "sk-gw" },
    });

    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        models: ["llama-3.3-70b"],
        capabilities: {},
        resolvedBaseUrl: "https://gateway.example/v1",
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0] as Connection;
    if (submitted.kind === "openai-compatible") {
      // The saved baseUrl is the resolver's promoted path, not the user's
      // raw input — otherwise the OpenAI SDK would route /chat/completions
      // to the bare host and miss the /v1 prefix.
      expect(submitted.baseUrl).toBe("https://gateway.example/v1");
    }
  });

  it("falls back to user input when no resolvedBaseUrl is returned", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    // Preset is index 0; kind is index 1.
    const kindSelect = screen.getAllByRole("combobox")[1];
    fireEvent.change(kindSelect, { target: { value: "openai-compatible" } });

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Gateway" },
    });
    fireEvent.change(screen.getByPlaceholderText(/api\.proto-labs/i), {
      target: { value: "https://gateway.example/v1" },
    });

    // Older server response without resolvedBaseUrl — should keep user input.
    mockFetch.mockResolvedValueOnce(jsonResponse({ models: ["llama-3.3-70b"], capabilities: {} }));

    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    const submitted = onSubmit.mock.calls[0][0] as Connection;
    if (submitted.kind === "openai-compatible") {
      expect(submitted.baseUrl).toBe("https://gateway.example/v1");
    }
  });

  it("exposes per-model capability checkboxes after fetch and persists toggles to the saved connection", async () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByPlaceholderText(/My Anthropic/i), {
      target: { value: "Claude" },
    });
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), { target: { value: "sk-x" } });

    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        models: ["claude-opus-4-7"],
        capabilities: { "claude-opus-4-7": ["text", "function_calling"] },
      })
    );
    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());

    // Click the capability summary to expand the inline editor for this row.
    fireEvent.click(screen.getByRole("button", { name: /edit capabilities for claude-opus-4-7/i }));

    // Vision starts unchecked (auto-detect didn't include it for this id);
    // toggle it on, and toggle function_calling off.
    const visionCheckbox = screen.getByRole("checkbox", { name: /vision for claude-opus-4-7/i });
    const fcCheckbox = screen.getByRole("checkbox", {
      name: /function_calling for claude-opus-4-7/i,
    });
    expect(visionCheckbox).not.toBeChecked();
    expect(fcCheckbox).toBeChecked();

    fireEvent.click(visionCheckbox);
    fireEvent.click(fcCheckbox);

    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0] as Connection;
    expect(submitted.modelCapabilities?.["claude-opus-4-7"]).toEqual(
      expect.arrayContaining(["text", "vision"])
    );
    expect(submitted.modelCapabilities?.["claude-opus-4-7"]).not.toContain("function_calling");
  });

  it("hydrates capability checkboxes from an existing connection's modelCapabilities", () => {
    const existing: Connection = {
      id: "c1",
      kind: "anthropic",
      name: "Claude",
      apiKey: "sk-x",
      availableModels: ["claude-haiku-4-5"],
      modelCapabilities: { "claude-haiku-4-5": ["text", "reasoning"] },
      enabled: true,
    };
    render(
      <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={() => {}} />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /edit capabilities for claude-haiku-4-5/i })
    );

    expect(screen.getByRole("checkbox", { name: /text for claude-haiku-4-5/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /reasoning for claude-haiku-4-5/i })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /vision for claude-haiku-4-5/i })
    ).not.toBeChecked();
  });

  it("seeds kind, baseUrl, and name when a preset is chosen in add mode", () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    // The preset dropdown is the FIRST select in add mode (kind is second).
    const presetSelect = screen.getAllByRole("combobox")[0];
    fireEvent.change(presetSelect, { target: { value: "groq" } });

    // Name + baseUrl get pre-filled. Querying by placeholder isolates the
    // input from the select option that also has the text "Groq".
    expect(screen.getByPlaceholderText(/My Anthropic/i)).toHaveValue("Groq");
    expect(screen.getByPlaceholderText(/api\.proto-labs/i)).toHaveValue(
      "https://api.groq.com/openai/v1"
    );
  });

  it("clears the form when 'Custom' is re-selected after a preset", () => {
    const onSubmit = vi.fn();
    render(<AddConnectionModal open={true} onClose={() => {}} onSubmit={onSubmit} />);

    const presetSelect = screen.getAllByRole("combobox")[0];
    fireEvent.change(presetSelect, { target: { value: "ollama-localhost" } });
    expect(screen.getByPlaceholderText(/My Anthropic/i)).toHaveValue("Ollama");

    fireEvent.change(presetSelect, { target: { value: "custom" } });
    expect(screen.getByPlaceholderText(/My Anthropic/i)).toHaveValue("");
    // After Custom resets to anthropic kind, the openai-compatible baseUrl
    // input is no longer rendered — assert the anthropic baseUrl placeholder
    // is empty instead.
    expect(screen.getByPlaceholderText(/api\.anthropic\.com/i)).toHaveValue("");
  });

  it("hides the preset dropdown in edit mode", () => {
    const existing: Connection = {
      id: "c1",
      kind: "anthropic",
      name: "Existing",
      apiKey: "sk-x",
      availableModels: ["claude-opus-4-7"],
      enabled: true,
    };
    render(
      <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={() => {}} />
    );
    // No "Preset" label — only Kind and (for anthropic-oauth) OAuth source
    // labels appear. Calling getByText on a non-matching label would throw.
    expect(screen.queryByText(/^Preset$/i)).toBeNull();
  });

  it("pre-fills fields when editing an existing connection", () => {
    const onSubmit = vi.fn();
    const existing: Connection = {
      id: "c1",
      kind: "openai-compatible",
      name: "Protolabs",
      baseUrl: "https://api.proto-labs.ai/v1",
      apiKey: "sk-existing",
      availableModels: ["llama-3.3-70b", "qwen-72b"],
      enabled: true,
    };
    render(
      <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={onSubmit} />
    );
    expect(screen.getByDisplayValue("Protolabs")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://api.proto-labs.ai/v1")).toBeInTheDocument();
    // Existing model count visible without re-fetching
    expect(screen.getByText(/2 models found/i)).toBeInTheDocument();
    // Save button label is "Save", not "Add"
    expect(screen.getByRole("button", { name: /^save$/i })).toBeInTheDocument();
  });

  it("preserves apiKeyRef when editing a ref-backed connection", () => {
    const onSubmit = vi.fn();
    // No plaintext apiKey — credential lives behind apiKeyRef. The schema
    // allows this for anthropic / openai-compatible. Without preservation
    // the save path silently drops the ref and persists an unusable conn.
    const existing: Connection = {
      id: "c1",
      kind: "openai-compatible",
      name: "Vault Gateway",
      baseUrl: "https://gateway.example/v1",
      apiKeyRef: "vault://kv/llm/gateway",
      availableModels: ["llama-3.3-70b"],
      enabled: true,
    };
    render(
      <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={onSubmit} />
    );
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const submitted = onSubmit.mock.calls[0][0] as Connection;
    if (submitted.kind === "openai-compatible") {
      expect(submitted.apiKeyRef).toBe("vault://kv/llm/gateway");
      expect(submitted.apiKey).toBeUndefined();
    }
  });

  it("drops apiKeyRef in favor of a plaintext apiKey entered during edit", async () => {
    const onSubmit = vi.fn();
    const existing: Connection = {
      id: "c1",
      kind: "anthropic",
      name: "Vault Anthropic",
      apiKeyRef: "vault://kv/anthropic",
      availableModels: ["claude-opus-4-7"],
      enabled: true,
    };
    render(
      <AddConnectionModal open={true} onClose={() => {}} editing={existing} onSubmit={onSubmit} />
    );

    // User pastes a plaintext key — schema docs: "ignored if apiKey is set",
    // so the saved connection should carry apiKey only and drop the ref.
    fireEvent.change(screen.getByPlaceholderText(/sk-/i), {
      target: { value: "sk-new" },
    });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ models: ["claude-opus-4-7"], capabilities: {} })
    );
    fireEvent.click(screen.getByRole("button", { name: /test & fetch models/i }));
    await waitFor(() => expect(screen.getByText(/1 model found/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    const submitted = onSubmit.mock.calls[0][0] as Connection;
    if (submitted.kind === "anthropic") {
      expect(submitted.apiKey).toBe("sk-new");
      expect(submitted.apiKeyRef).toBeUndefined();
    }
  });
});
