import { describe, expect, it, vi, beforeEach } from "vitest";
import { EVENTS } from "../types";

const invokeMock = vi.fn();
const listenMock = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args)
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args)
}));

import {
  getEngineStatus,
  listSessionSummaries,
  loadSession,
  onFence,
  onHardware,
  onMetrics,
  onVersionCommit,
  rollbackToVersion,
  startEvolutionStream,
  triggerAtomicSwap
} from "../api";

describe("api bridge", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    listenMock.mockReset();
  });

  it("invokes tauri commands with expected command ids", async () => {
    invokeMock.mockResolvedValue({});

    await getEngineStatus();
    await startEvolutionStream();
    await triggerAtomicSwap();

    expect(invokeMock).toHaveBeenNthCalledWith(1, "get_engine_status");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "start_evolution_stream");
    expect(invokeMock).toHaveBeenNthCalledWith(3, "trigger_atomic_swap");
  });

  it("passes targetVersion through to rollback_to_version", async () => {
    invokeMock.mockResolvedValue({ version_id: 5 });

    await rollbackToVersion(2);

    expect(invokeMock).toHaveBeenCalledWith("rollback_to_version", { targetVersion: 2 });
  });

  it("passes sessionId through to load_session and exposes list_session_summaries", async () => {
    invokeMock.mockResolvedValue([]);
    await listSessionSummaries();
    expect(invokeMock).toHaveBeenCalledWith("list_session_summaries");

    invokeMock.mockResolvedValue({ summary: {}, events: [] });
    await loadSession(42);
    expect(invokeMock).toHaveBeenCalledWith("load_session", { sessionId: 42 });
  });

  it("registers listeners on expected studio event channels", async () => {
    const unlisten = vi.fn();
    listenMock.mockResolvedValue(unlisten);

    await onMetrics(() => undefined);
    await onVersionCommit(() => undefined);
    await onFence(() => undefined);
    await onHardware(() => undefined);

    expect(listenMock).toHaveBeenNthCalledWith(1, EVENTS.METRICS, expect.any(Function));
    expect(listenMock).toHaveBeenNthCalledWith(2, EVENTS.VERSION_COMMIT, expect.any(Function));
    expect(listenMock).toHaveBeenNthCalledWith(3, EVENTS.FENCE, expect.any(Function));
    expect(listenMock).toHaveBeenNthCalledWith(4, EVENTS.HARDWARE, expect.any(Function));
  });
});
