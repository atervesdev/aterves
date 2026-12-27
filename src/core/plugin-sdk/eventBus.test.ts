import { describe, expect, test } from "bun:test";
import { createPluginEventBus, getHostEventBus } from "./eventBus";
import { base64ToBytes, bytesToBase64 } from "./fsApi";

describe("plugin-sdk eventBus", () => {
  test("delivers events to subscribers, isolates topics, and supports unsubscribe", () => {
    const bus = createPluginEventBus();
    const receivedA: unknown[] = [];
    const receivedB: unknown[] = [];

    const offA = bus.on("workspace:refresh", (payload) => receivedA.push(payload));
    bus.on("other:event", (payload) => receivedB.push(payload));

    bus.emit("workspace:refresh", { id: "ws-1" });
    expect(receivedA).toEqual([{ id: "ws-1" }]);
    expect(receivedB).toEqual([]);

    offA();
    offA(); // Safe to call repeatedly
    bus.emit("workspace:refresh", { id: "ws-2" });
    expect(receivedA).toEqual([{ id: "ws-1" }]);
  });

  test("isolates throwing listeners so subsequent handlers still receive events", () => {
    const bus = createPluginEventBus();
    const calls: string[] = [];
    const origError = console.error;
    const logged: unknown[] = [];
    console.error = (...args: unknown[]) => logged.push(args);

    try {
      bus.on("test:err", () => {
        calls.push("first");
        throw new Error("boom");
      });
      bus.on("test:err", () => {
        calls.push("second");
      });

      bus.emit("test:err", 42);
    } finally {
      console.error = origError;
    }

    expect(calls).toEqual(["first", "second"]);
    expect(logged).toHaveLength(1);
  });

  test("returns stable shared host event bus singleton", () => {
    const bus1 = getHostEventBus();
    const bus2 = getHostEventBus();
    expect(bus1).toBe(bus2);

    let seen: unknown = null;
    const off = bus1.on("host:ping", (p) => {
      seen = p;
    });
    bus2.emit("host:ping", "pong");
    off();
    expect(seen).toBe("pong");
  });
});

describe("plugin-sdk binary base64 codec", () => {
  test("round-trips empty, small, and multi-chunk (>32KB) Uint8Arrays", () => {
    expect(base64ToBytes(bytesToBase64(new Uint8Array(0)))).toEqual(new Uint8Array(0));

    const small = new Uint8Array([0, 1, 127, 128, 254, 255]);
    expect(base64ToBytes(bytesToBase64(small))).toEqual(small);

    const large = new Uint8Array(40_000);
    for (let i = 0; i < large.length; i++) {
      large[i] = i & 0xff;
    }
    expect(base64ToBytes(bytesToBase64(large))).toEqual(large);
  });
});
