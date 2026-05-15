import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { EvolutionMetrics, FenceState, HardwareState, VersionNode } from "../types";

const getEngineStatusMock = vi.fn();
const startEvolutionStreamMock = vi.fn();

let metricsHandler: ((m: EvolutionMetrics) => void) | null = null;
let commitHandler: ((v: VersionNode) => void) | null = null;
let fenceHandler: ((f: FenceState) => void) | null = null;
let hardwareHandler: ((h: HardwareState) => void) | null = null;

const onMetricsMock = vi.fn(async (cb: (m: EvolutionMetrics) => void) => {
  metricsHandler = cb;
  return () => undefined;
});
const onVersionCommitMock = vi.fn(async (cb: (v: VersionNode) => void) => {
  commitHandler = cb;
  return () => undefined;
});
const onFenceMock = vi.fn(async (cb: (f: FenceState) => void) => {
  fenceHandler = cb;
  return () => undefined;
});
const onHardwareMock = vi.fn(async (cb: (h: HardwareState) => void) => {
  hardwareHandler = cb;
  return () => undefined;
});

vi.mock("../api", () => ({
  getEngineStatus: (...args: unknown[]) => getEngineStatusMock(...args),
  startEvolutionStream: (...args: unknown[]) => startEvolutionStreamMock(...args),
  onMetrics: (...args: unknown[]) => onMetricsMock(...args),
  onVersionCommit: (...args: unknown[]) => onVersionCommitMock(...args),
  onFence: (...args: unknown[]) => onFenceMock(...args),
  onHardware: (...args: unknown[]) => onHardwareMock(...args)
}));

import { useEvolutionStream } from "../hooks/useEvolutionStream";

function metric(ts: number, loss: number): EvolutionMetrics {
  return {
    ts_ms: ts,
    loss,
    grad_norm: 0.1,
    grad_scale_factor: 1,
    accum_current: 0,
    accum_target: 4,
    version_id: 1,
    fence: null
  };
}

describe("useEvolutionStream", () => {
  beforeEach(() => {
    metricsHandler = null;
    commitHandler = null;
    fenceHandler = null;
    hardwareHandler = null;

    getEngineStatusMock.mockResolvedValue({
      global_version: 1,
      active_version: 1,
      chain_head: { version_id: 1, parent_version: null, committed_at_ms: 1, reason: "bootstrap" },
      layer_policies: [],
      tensors: []
    });
    startEvolutionStreamMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("bootstraps status + seeds commits from chain_head", async () => {
    const { result } = renderHook(() => useEvolutionStream());

    await waitFor(() => {
      expect(result.current.status?.active_version).toBe(1);
      expect(result.current.commits).toHaveLength(1);
      expect(result.current.commits[0].reason).toBe("bootstrap");
    });
    expect(startEvolutionStreamMock).toHaveBeenCalledTimes(1);
  });

  it("keeps metrics bounded to the last 240 samples", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(metricsHandler).toBeTruthy());

    act(() => {
      for (let i = 0; i < 260; i++) {
        metricsHandler?.(metric(i, i * 0.01));
      }
    });

    await waitFor(() => {
      expect(result.current.metrics).toHaveLength(240);
      expect(result.current.metrics[0].ts_ms).toBe(20);
      expect(result.current.metrics.at(-1)?.ts_ms).toBe(259);
    });
  });

  it("dedupes commits by version_id and caps chain length", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(commitHandler).toBeTruthy());

    act(() => {
      commitHandler?.({ version_id: 2, parent_version: 1, committed_at_ms: 2, reason: "first" });
      commitHandler?.({ version_id: 2, parent_version: 1, committed_at_ms: 3, reason: "retry" });
    });

    await waitFor(() => {
      const v2 = result.current.commits.filter((c) => c.version_id === 2);
      expect(v2).toHaveLength(1);
      expect(v2[0].reason).toBe("retry");
    });

    act(() => {
      for (let i = 3; i < 40; i++) {
        commitHandler?.({ version_id: i, parent_version: i - 1, committed_at_ms: i, reason: `c${i}` });
      }
    });

    await waitFor(() => {
      expect(result.current.commits.length).toBeLessThanOrEqual(32);
      expect(result.current.commits.at(-1)?.version_id).toBe(39);
    });
  });

  it("advances status.active_version and chain_head on commit events", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(commitHandler).toBeTruthy());

    act(() => {
      commitHandler?.({ version_id: 5, parent_version: 1, committed_at_ms: 5, reason: "jump" });
    });

    await waitFor(() => {
      expect(result.current.status?.active_version).toBe(5);
      expect(result.current.status?.global_version).toBe(5);
      expect(result.current.status?.chain_head?.reason).toBe("jump");
    });
  });

  it("resets swapping on fence Done and Error", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(fenceHandler).toBeTruthy());

    act(() => {
      result.current.setSwapping(true);
    });
    expect(result.current.swapping).toBe(true);

    act(() => {
      fenceHandler?.({ phase: "Swap", progress: 0.6, queue_depth: 2, message: "mid" });
    });
    expect(result.current.swapping).toBe(true);

    act(() => {
      fenceHandler?.({ phase: "Done", progress: 1, queue_depth: 0, message: "done" });
    });
    await waitFor(() => expect(result.current.swapping).toBe(false));

    act(() => {
      result.current.setSwapping(true);
      fenceHandler?.({ phase: "Error", progress: 1, queue_depth: 0, message: "failed" });
    });
    await waitFor(() => expect(result.current.swapping).toBe(false));
  });

  it("records distinct fence transitions while deduping repeats and capping history at 64", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(fenceHandler).toBeTruthy());

    act(() => {
      fenceHandler?.({ phase: "Prepare", progress: 0.1, queue_depth: 1, message: "p" });
      fenceHandler?.({ phase: "Prepare", progress: 0.2, queue_depth: 1, message: "p" });
      fenceHandler?.({ phase: "Swap", progress: 0.5, queue_depth: 1, message: "s" });
      fenceHandler?.({ phase: "Done", progress: 1, queue_depth: 0, message: "ok" });
    });

    await waitFor(() => {
      expect(result.current.fenceEvents.map((e) => e.fence.phase)).toEqual(["Prepare", "Swap", "Done"]);
    });

    act(() => {
      for (let i = 0; i < 80; i++) {
        const phase = i % 2 === 0 ? "Prepare" : "Swap";
        fenceHandler?.({ phase, progress: 0.1, queue_depth: 0, message: `m${i}` });
      }
    });

    await waitFor(() => {
      expect(result.current.fenceEvents.length).toBeLessThanOrEqual(64);
      expect(result.current.fenceEvents.at(-1)?.fence.message).toMatch(/m\d+/);
    });
  });

  it("mirrors hardware events to state", async () => {
    const { result } = renderHook(() => useEvolutionStream());
    await waitFor(() => expect(hardwareHandler).toBeTruthy());

    act(() => {
      hardwareHandler?.({ backend: "custom", queue_depth: 7, online: false });
    });

    await waitFor(() => {
      expect(result.current.hardware).toEqual({ backend: "custom", queue_depth: 7, online: false });
    });
  });
});
