// Disposable synthetic JSONL child. No Codex, credentials, network or game state.
import { createInterface } from "node:readline";
import process from "node:process";

const mode = process.argv[2] ?? "normal";
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const terminalBatch = (request, result) => {
  const response = { id: request.id, result };
  const after = mode.endsWith("server-request")
    ? { id: request.id, method: "account/chatgptAuthTokens/refresh", params: {} }
    : mode.endsWith("duplicate-response")
      ? response
      : { id: request.id, result: {}, error: { code: -1, message: "FAKE_SECRET" } };
  process.stdout.write(`${JSON.stringify(response)}\n${JSON.stringify(after)}\n`);
};
let initialized = false;
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  const reply = (result) => emit({ id: request.id, result });
  if (request.method === "initialize") {
    reply({ userAgent: "fixture", platformFamily: "unix", platformOs: "fixture" });
  } else if (request.method === "initialized") {
    initialized = true;
  } else if (!initialized) {
    process.exit(11);
  } else if (request.method === "config/read") {
    if (JSON.stringify(request.params) !== '{"includeLayers":true}') process.exit(12);
    if (mode === "hold") continue;
    if (mode === "server-request") {
      emit({ id: request.id, method: "account/chatgptAuthTokens/refresh", params: {} });
      continue;
    }
    const config = {
      model_provider: "openai",
      approval_policy: "never",
      sandbox_mode: "read-only",
      web_search: "disabled",
      model: "FAKE_PRIVATE_MODEL",
      developer_instructions: "FAKE_PRIVATE_INSTRUCTIONS",
      model_providers: { fixture: { experimental_bearer_token: "FAKE_SECRET" } },
    };
    if (mode === "provider") config.model_provider = "FAKE_PRIVATE_PROVIDER";
    if (mode === "sandbox") config.sandbox_mode = "danger-full-access";
    if (mode === "approval") config.approval_policy = "on-request";
    if (mode === "web") config.web_search = "live";
    if (mode === "unknown-policy") config.sandbox_mode = "future-sandbox";
    if (mode === "null-policy") {
      config.model_provider = null;
      config.approval_policy = null;
      config.sandbox_mode = null;
      config.web_search = null;
    }
    let source = "sessionFlags";
    if (mode === "unknown-source") source = "future-source";
    if (mode === "managed-source") source = "mdm";
    const layer = {
      name: { type: source, file: "/FAKE_PRIVATE_PROFILE", domain: "FAKE_PRIVATE_DOMAIN" },
      version: "FAKE_PRIVATE_LAYER_VERSION",
      config: { secret: "FAKE_SECRET" },
      disabledReason: null,
    };
    reply({
      config,
      origins: { private: { path: "/FAKE_PRIVATE_PROFILE" } },
      layers: mode === "layers-limit" ? Array(33).fill(layer) : [layer],
    });
  } else if (request.method === "configRequirements/read") {
    if (JSON.stringify(request.params) !== "{}") process.exit(13);
    const result = {
      requirements:
        mode === "managed"
          ? { hooks: { secret: "FAKE_SECRET" }, featureRequirements: { hooks: true } }
          : mode === "unknown-requirement"
            ? { futurePolicy: "FAKE_PRIVATE_POLICY" }
            : mode === "empty-requirement"
              ? {}
              : mode === "malformed-requirement"
                ? []
                : null,
    };
    if (mode.startsWith("final-config-")) terminalBatch(request, result);
    else reply(result);
  } else if (request.method === "account/read") {
    if (JSON.stringify(request.params) !== '{"refreshToken":false}') process.exit(14);
    let account = {
      type: "chatgpt",
      email: "FAKE_PRIVATE_EMAIL",
      planType: "FAKE_PRIVATE_PLAN",
      accessToken: "FAKE_SECRET",
    };
    if (mode === "signed-out" || mode === "no-auth-provider") account = null;
    if (mode === "api-key") account.type = "apiKey";
    if (mode === "bedrock") account.type = "amazonBedrock";
    if (mode === "unknown-auth") account.type = "future-secret-auth";
    const result = {
      account,
      requiresOpenaiAuth: mode === "malformed-account" ? "yes" : mode !== "no-auth-provider",
      private: "FAKE_SECRET",
    };
    if (mode.startsWith("final-auth-")) terminalBatch(request, result);
    else reply(result);
  } else {
    // Any login, logout, inference, refresh or non-allowlisted method fails the fixture.
    process.exit(15);
  }
}
