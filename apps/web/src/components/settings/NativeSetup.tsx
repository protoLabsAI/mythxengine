"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createNativeControlClient, type NativeControlStatus } from "@/lib/native-control";
import { getTauriInvoke } from "@/lib/license/tauri-keychain";

/** Deliberately separate from persisted connection/settings state. */
export function NativeSetup() {
  const [client] = useState(() => createNativeControlClient());
  const [desktop, setDesktop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Not paired. Native execution is disabled.");
  const mounted = useRef(false);
  const operation = useRef(0);
  const pairingInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    setDesktop(getTauriInvoke() !== null);
    const clear = () => {
      operation.current++;
      client.clear();
      if (pairingInput.current) pairingInput.current.value = "";
      setBusy(false);
      setMessage("Not paired. Native execution is disabled.");
    };
    window.addEventListener("pagehide", clear);
    return () => {
      mounted.current = false;
      operation.current++;
      client.clear();
      if (pairingInput.current) pairingInput.current.value = "";
      window.removeEventListener("pagehide", clear);
    };
  }, [client]);

  async function run(action: () => Promise<NativeControlStatus>) {
    const current = ++operation.current;
    setBusy(true);
    setMessage("Checking local control connection…");
    try {
      const status = await action();
      if (mounted.current && current === operation.current) {
        setMessage(
          `Last check: local control connected. ${status.runtimes.length} native runtimes listed; none admitted for execution. Native execution is disabled.`
        );
      }
    } catch {
      if (mounted.current && current === operation.current) {
        setMessage(
          "Could not pair. Keep the approved launcher open; restart it for a new development code. Native execution is disabled."
        );
      }
    } finally {
      if (mounted.current && current === operation.current) setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-8 text-[var(--foreground)]">
      <h1 className="font-pixel text-[length:var(--typo-heading)]">Local provider setup preview</h1>
      <p>
        This connects only to local control status. Claude and Codex are not launched, signed in,
        verified, or enabled here.
      </p>
      {desktop ? (
        <Button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const invoke = getTauriInvoke();
              if (!invoke) throw new Error("Native control unavailable");
              return client.desktop((command) => invoke<unknown>(command));
            })
          }
        >
          Connect desktop control
        </Button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const field = event.currentTarget.elements.namedItem("pairing-code");
            if (!(field instanceof HTMLInputElement)) return;
            const code = field.value;
            field.value = "";
            void run(() => client.pair(code));
          }}
        >
          <p>
            Start <code>pnpm dev:native</code> in your own terminal, then enter its one-time code.
            Ordinary dev startup cannot pair. Keep that terminal open.
          </p>
          <label className="block" htmlFor="pairing-code">
            One-time pairing code
          </label>
          <input
            ref={pairingInput}
            id="pairing-code"
            name="pairing-code"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            minLength={43}
            maxLength={43}
            pattern="[A-Za-z0-9_\-]{43}"
            disabled={busy}
            className="w-full border-2 border-[var(--primary)] bg-[var(--surface)] p-3"
          />
          <Button type="submit" disabled={busy}>
            Pair local control
          </Button>
        </form>
      )}
      <p role="status" aria-live="polite">
        {message}
      </p>
      <p>
        Connection authority is held only in this page’s memory and cleared when you leave or
        reload. Development codes expire after five minutes and can be used once.
      </p>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => {
          operation.current++;
          client.clear();
          setMessage("Not paired. Native execution is disabled.");
        }}
      >
        Forget this page’s connection
      </Button>
      <p>
        <a href="/">Back to MythX Engine</a>
      </p>
    </main>
  );
}
