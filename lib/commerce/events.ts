import crypto from "node:crypto";
import type { RealtimeEventName, RealtimeEventPayload } from "./types";

type Listener = (payload: RealtimeEventPayload) => void;

class RealtimeEventBus {
  private listeners = new Set<Listener>();
  private recentEvents: RealtimeEventPayload[] = [];
  private maxBuffer = 100;

  publish<T>(event: RealtimeEventName, data: T): RealtimeEventPayload<T> {
    const payload: RealtimeEventPayload<T> = {
      id: crypto.randomUUID(),
      event,
      version: 1,
      timestamp: new Date().toISOString(),
      data,
    };

    this.recentEvents.unshift(payload);
    if (this.recentEvents.length > this.maxBuffer) {
      this.recentEvents.length = this.maxBuffer;
    }

    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch {
        // Ignore broken listener
      }
    }

    return payload;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getRecent(limit = 25): RealtimeEventPayload[] {
    return this.recentEvents.slice(0, limit);
  }
}

const globalForEvents = globalThis as unknown as {
  __quaviteEventBus?: RealtimeEventBus;
};

export const eventBus =
  globalForEvents.__quaviteEventBus ??
  (globalForEvents.__quaviteEventBus = new RealtimeEventBus());
