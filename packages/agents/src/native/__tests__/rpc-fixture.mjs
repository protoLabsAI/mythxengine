// Synthetic app-server only. No provider binary, auth files, network, or game data.
import process from "node:process";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { setTimeout, setInterval } from "node:timers";

const mode = process.argv[2] ?? "normal";
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const batch = (values) =>
  process.stdout.write(values.map((value) => JSON.stringify(value)).join("\n") + "\n");
if (mode === "unread") {
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
} else {
  if (mode === "slow-reader") await new Promise((resolve) => setTimeout(resolve, 100));
  let initialized = false;
  let turns = 0;
  const deferred = [];
  for await (const line of createInterface({ input: process.stdin })) {
    const request = JSON.parse(line);
    if (mode === "slow-reader") {
      emit({ index: request.index });
      continue;
    }
    if (!request.method) {
      emit({ method: "fixture/serverReply", params: request });
      continue;
    }
    const reply = (result) => emit({ id: request.id, result });
    if (request.method === "initialize") {
      reply({
        userAgent: "fixture",
        codexHome: "/FAKE_PRIVATE_PROFILE",
        platformFamily: "unix",
        platformOs: "fixture",
      });
      continue;
    }
    if (request.method === "initialized") {
      initialized = true;
      continue;
    }
    if (!initialized || "jsonrpc" in request) {
      emit({ id: request.id, error: { code: -1, message: "wrong handshake" } });
      continue;
    }
    if (request.method === "thread/start") {
      const thread = { id: "thread" };
      batch([
        { method: "thread/started", params: { thread } },
        { id: request.id, result: { thread, model: "fixture-default" } },
      ]);
    } else if (request.method === "turn/start") {
      const turnId = `turn-${++turns}`;
      const turn = { id: turnId, status: "inProgress", error: null };
      const ids = { threadId: "thread", turnId };
      const response = { id: request.id, result: { turn } };
      const events = [
        { method: "turn/started", params: { threadId: "thread", turn } },
        { method: "item/agentMessage/delta", params: { ...ids, itemId: "item", delta: "旅" } },
        {
          method: "item/completed",
          params: { ...ids, item: { id: "item", type: "agentMessage", text: "旅" } },
        },
      ];
      const done = {
        method: "turn/completed",
        params: {
          threadId: "thread",
          turn: {
            ...turn,
            status: mode === "failed-turn" ? "failed" : "completed",
            error: mode === "failed-turn" ? { message: "FAKE_SECRET" } : null,
          },
        },
      };
      if (mode === "hold" || mode === "interrupt-terminal-first") {
        batch([response, events[0]]);
        continue;
      }
      if (mode === "wrong-turn") events[1].params.turnId = "rogue";
      if (mode === "foreign-thread")
        events.unshift({
          method: "turn/completed",
          params: { threadId: "other", turn: { ...turn, status: "completed" } },
        });
      if (mode === "unknown-notification")
        events.unshift({ method: "future/progress", params: { newField: true } });
      if (mode === "early-flood") {
        batch([...Array.from({ length: 129 }, () => events[1]), response]);
        continue;
      }
      events.push(done);
      if (mode === "late-informational")
        events.push({
          method: "thread/tokenUsage/updated",
          params: { ...ids, tokenUsage: { total: 1 } },
        });
      if (mode === "late-unknown")
        events.push({ method: "future/metadata", params: { ...ids, future: true } });
      if (mode === "duplicate-terminal") events.push(done);
      batch(mode === "early-first" ? [...events, response] : [response, ...events]);
    } else if (request.method === "turn/interrupt") {
      if (mode === "interrupt-terminal-first") {
        emit({
          method: "turn/completed",
          params: {
            threadId: "thread",
            turn: { id: request.params.turnId, status: "interrupted", error: null },
          },
        });
        setTimeout(() => reply({}), 200);
        continue;
      }
      reply({});
      setTimeout(
        () =>
          emit({
            method: "turn/completed",
            params: {
              threadId: "thread",
              turn: { id: request.params.turnId, status: "interrupted", error: null },
            },
          }),
        25
      );
    } else if (request.method === "fixture/defer") {
      deferred.push(request);
      if (deferred.length === 2)
        batch(deferred.reverse().map((entry) => ({ id: entry.id, result: entry.params })));
    } else if (request.method === "fixture/hold") {
      // Intentionally never respond.
    } else if (request.method === "fixture/server") {
      const call = {
        id: request.id,
        method: request.params.method ?? "fixture/tool",
        params: { value: 1 },
      };
      const calls = [call];
      if (request.params.duplicate) calls.push(call);
      if (request.params.stringId) calls.push({ ...call, id: String(call.id) });
      if (request.params.overflow) calls.push({ ...call, id: call.id + 100 });
      batch([...calls, { id: request.id, result: { clientResponse: true } }]);
    } else if (request.method === "fixture/bad-response") {
      const type = request.params.type;
      if (type === "malformed") process.stdout.write("FAKE_SECRET_NOT_JSON\n");
      else if (type === "truncated") {
        process.stdout.write('{"id":');
        process.exit();
      } else if (type === "stderr") process.stderr.write("S".repeat(65536));
      else if (type === "stdout") process.stdout.write(" ".repeat(65536));
      else if (type === "unknown-id") emit({ id: 99999, result: {} });
      else if (type === "string-id") emit({ id: String(request.id), result: {} });
      else if (type === "both")
        emit({ id: request.id, result: {}, error: { code: -1, message: "FAKE_SECRET" } });
      else if (type === "missing") emit({ id: request.id });
      else if (type === "duplicate")
        batch([
          { id: request.id, result: {} },
          { id: request.id, result: {} },
        ]);
      else if (type === "crash") process.exit(7);
      else if (type === "descendant") {
        const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
          stdio: ["ignore", "inherit", "inherit"],
        });
        child.unref();
        process.exit(0);
      }
    } else if (request.method === "fixture/error") {
      emit({
        id: request.id,
        error: { code: -32000, message: "FAKE_SECRET", data: { token: "FAKE_SECRET" } },
      });
    } else reply(request.params);
  }
}
