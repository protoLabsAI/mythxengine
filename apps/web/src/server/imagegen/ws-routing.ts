import type { BusEvent } from "../eventBus";

const IMAGEGEN_CLIENT_COMMANDS = new Set([
  "IMAGEGEN_REQUEST",
  "IMAGEGEN_CANCEL",
  "IMAGEGEN_STATUS",
]);

export function isImageGenClientCommand(type: string, channel?: string): boolean {
  return channel === "imagegen:requests" && IMAGEGEN_CLIENT_COMMANDS.has(type);
}

export function isImageGenEventForSession(event: BusEvent, sessionId: string): boolean {
  return event.sessionId === sessionId;
}

interface Correlation {
  clientRequestId: string;
  serviceRequestId: string;
  sessionId: string;
}

function requestIdOf(event: BusEvent): string | null {
  const requestId = (event.payload as { requestId?: unknown } | undefined)?.requestId;
  return typeof requestId === "string" && requestId ? requestId : null;
}

function clientKey(sessionId: string, requestId: string): string {
  return JSON.stringify([sessionId, requestId]);
}

/**
 * The Python sidecar protocol does not echo a session ID. Give each outbound
 * request a server-owned ID and restore the client ID plus owner on replies.
 */
export class ImageGenServiceCorrelation {
  readonly #makeId: () => string;
  readonly #byClient = new Map<string, Correlation>();
  readonly #byService = new Map<string, Correlation>();

  constructor(makeId: () => string) {
    this.#makeId = makeId;
  }

  toService(event: BusEvent): BusEvent | null {
    const clientRequestId = requestIdOf(event);
    const sessionId = event.sessionId;
    if (!clientRequestId || !sessionId || !isImageGenClientCommand(event.type, event.channel)) {
      return null;
    }

    const key = clientKey(sessionId, clientRequestId);
    let correlation = this.#byClient.get(key);
    if (event.type === "IMAGEGEN_REQUEST") {
      if (correlation) return null;
      correlation = {
        clientRequestId,
        serviceRequestId: this.#makeId(),
        sessionId,
      };
      this.#byClient.set(key, correlation);
      this.#byService.set(correlation.serviceRequestId, correlation);
    } else if (!correlation) {
      return null;
    }

    const payload = event.payload as Record<string, unknown>;
    const worldPackId = payload.worldPackId === sessionId ? sessionId : undefined;
    return {
      ...event,
      payload: {
        ...payload,
        requestId: correlation.serviceRequestId,
        sessionId,
        worldPackId,
      },
    };
  }

  fromService(event: BusEvent): BusEvent | null {
    const serviceRequestId = requestIdOf(event);
    if (!serviceRequestId) return null;
    const correlation = this.#byService.get(serviceRequestId);
    if (!correlation) return null;

    const routed = {
      ...event,
      channel: `imagegen:${correlation.clientRequestId}:progress`,
      sessionId: correlation.sessionId,
      payload: {
        ...(event.payload as Record<string, unknown>),
        requestId: correlation.clientRequestId,
      },
    };

    if (event.type === "IMAGEGEN_COMPLETE" || event.type === "IMAGEGEN_ERROR") {
      this.#byService.delete(serviceRequestId);
      this.#byClient.delete(clientKey(correlation.sessionId, correlation.clientRequestId));
    }
    return routed;
  }
}
