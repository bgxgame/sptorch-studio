import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App";
import type { EvolutionMetrics, FenceState, HardwareState, VersionNode } from "../types";

vi.mock("../components/VersionGraph", () => ({
  default: ({
    activeVersion,
    onRollback,
    rollbackError
  }: {
    activeVersion?: number | null;
    onRollback?: (target: number) => void;
    rollbackError?: string | null;
  }) => (
    <div data-testid="version-graph">
      <div>active:{activeVersion ?? "none"}</div>
      {rollbackError && <div>rollback-error:{rollbackError}</div>}
      <button type="button" onClick={() => onRollback?.(2)}>
        mock-rollback-to-2
      </button>
    </div>
  )
}));

vi.mock("../components/MetricsStream", () => ({
  default: ({ metrics, commits }: { metrics: EvolutionMetrics[]; commits: VersionNode[] }) => (
    <div data-testid="metrics-stream">
      <div>metrics-count:{metrics.length}</div>
      <div>commits-count:{commits.length}</div>
      <div>latest-loss:{metrics.at(-1)?.loss?.toFixed(4) ?? "-"}</div>
    </div>
  )
}));

vi.mock("../components/TensorMap", () => ({
  default: ({ tensors }: { tensors: unknown[] }) => <div data-testid="tensor-map">tensors-count:{tensors.length}</div>
}));

vi.mock("../components/FencePanel", () => ({
  default: ({ swapping }: { onSwap: () => void; swapping: boolean }) => (
    <div data-testid="fence-panel">fence-panel:{swapping ? "swapping" : "idle"}</div>
  )
}));

const getEngineStatusMock = vi.fn();
const startEvolutionStreamMock = vi.fn();
const triggerAtomicSwapMock = vi.fn();
const rollbackToVersionMock = vi.fn();
const listSessionSummariesMock = vi.fn();
const loadSessionMock = vi.fn();
const getTensorDiffMock = vi.fn();
const listTaskCommandsMock = vi.fn();
const listTasksMock = vi.fn();
const getTaskLogsMock = vi.fn();
const getRuntimeResourcesMock = vi.fn();
const startTaskMock = vi.fn();
const cancelTaskMock = vi.fn();

let metricsHandler: ((m: EvolutionMetrics) => void) | null = null;
let commitHandler: ((v: VersionNode) => void) | null = null;
let fenceHandler: ((f: FenceState) => void) | null = null;
let hardwareHandler: ((h: HardwareState) => void) | null = null;
let taskUpdatedHandler: ((task: unknown) => void) | null = null;
let taskLogHandler: ((log: unknown) => void) | null = null;
let runtimeResourcesHandler: ((resources: unknown[]) => void) | null = null;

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
const onTaskUpdatedMock = vi.fn(async (cb: (task: unknown) => void) => {
  taskUpdatedHandler = cb;
  return () => undefined;
});
const onTaskLogMock = vi.fn(async (cb: (log: unknown) => void) => {
  taskLogHandler = cb;
  return () => undefined;
});
const onRuntimeResourcesMock = vi.fn(async (cb: (resources: unknown[]) => void) => {
  runtimeResourcesHandler = cb;
  return () => undefined;
});

vi.mock("../api", () => ({
  getEngineStatus: (...args: unknown[]) => getEngineStatusMock(...args),
  startEvolutionStream: (...args: unknown[]) => startEvolutionStreamMock(...args),
  triggerAtomicSwap: (...args: unknown[]) => triggerAtomicSwapMock(...args),
  rollbackToVersion: (...args: unknown[]) => rollbackToVersionMock(...args),
  listSessionSummaries: (...args: unknown[]) => listSessionSummariesMock(...args),
  loadSession: (...args: unknown[]) => loadSessionMock(...args),
  getTensorDiff: (...args: unknown[]) => getTensorDiffMock(...args),
  listTaskCommands: (...args: unknown[]) => listTaskCommandsMock(...args),
  listTasks: (...args: unknown[]) => listTasksMock(...args),
  getTaskLogs: (...args: unknown[]) => getTaskLogsMock(...args),
  getRuntimeResources: (...args: unknown[]) => getRuntimeResourcesMock(...args),
  startTask: (...args: unknown[]) => startTaskMock(...args),
  cancelTask: (...args: unknown[]) => cancelTaskMock(...args),
  onMetrics: (...args: unknown[]) => onMetricsMock(...args),
  onVersionCommit: (...args: unknown[]) => onVersionCommitMock(...args),
  onFence: (...args: unknown[]) => onFenceMock(...args),
  onHardware: (...args: unknown[]) => onHardwareMock(...args),
  onTaskUpdated: (...args: unknown[]) => onTaskUpdatedMock(...args),
  onTaskLog: (...args: unknown[]) => onTaskLogMock(...args),
  onRuntimeResources: (...args: unknown[]) => onRuntimeResourcesMock(...args)
}));

describe("App event flow", () => {
  beforeEach(() => {
    metricsHandler = null;
    commitHandler = null;
    fenceHandler = null;
    hardwareHandler = null;
    taskUpdatedHandler = null;
    taskLogHandler = null;
    runtimeResourcesHandler = null;

    getEngineStatusMock.mockResolvedValue({
      global_version: 1,
      active_version: 1,
      chain_head: {
        version_id: 1,
        parent_version: null,
        committed_at_ms: 1,
        reason: "bootstrap"
      },
      layer_policies: [
        { layer_name: "embedding", policy: "Single" },
        { layer_name: "block0.attn", policy: "Double" }
      ],
      tensors: [
        {
          tensor_id: "t0",
          shape: [2, 4],
          strides: [4, 1],
          offset: 0,
          numel: 8,
          dtype: "F32",
          device: "CPU",
          pointers: { active_ptr: "a", shadow_ptr: null, active_version: 1, shadow_version: null }
        }
      ]
    });
    startEvolutionStreamMock.mockResolvedValue(undefined);
    triggerAtomicSwapMock.mockResolvedValue(undefined);
    rollbackToVersionMock.mockResolvedValue({
      version_id: 4,
      parent_version: 3,
      committed_at_ms: 99,
      reason: "rollback_to_v2"
    });
    listSessionSummariesMock.mockResolvedValue([]);
    loadSessionMock.mockResolvedValue({
      summary: {
        session_id: 1,
        started_at_ms: 1,
        ended_at_ms: 2,
        event_count: 0,
        metrics_count: 0,
        commit_count: 0,
        fence_count: 0,
        min_version: null,
        max_version: null,
        last_reason: null
      },
      events: []
    });
    getTensorDiffMock.mockResolvedValue({
      from_version: 1,
      to_version: 2,
      entries: []
    });
    listTaskCommandsMock.mockResolvedValue([
      { command_id: "npm_test", label: "npm run test", description: "Run frontend Vitest suite", resource: "Local CPU Runtime" },
      { command_id: "gpu_probe", label: "nvidia-smi", description: "Probe local GPU runtime availability", resource: "SPTorch HAL Backend" }
    ]);
    listTasksMock.mockResolvedValue([]);
    getTaskLogsMock.mockResolvedValue([]);
    getRuntimeResourcesMock.mockResolvedValue([
      { name: "Local CPU Runtime", status: "idle", detail: "local task runner", queue_depth: 0, online: true },
      { name: "Cloud GPU Runtime", status: "planned", detail: "planned cloud gpu", queue_depth: 0, online: false }
    ]);
    startTaskMock.mockResolvedValue({
      task_id: 1,
      command_id: "npm_test",
      label: "npm run test",
      resource: "Local CPU Runtime",
      status: "Queued",
      exit_code: null,
      started_at_ms: null,
      finished_at_ms: null
    });
    cancelTaskMock.mockResolvedValue({
      task_id: 1,
      command_id: "npm_test",
      label: "npm run test",
      resource: "Local CPU Runtime",
      status: "Canceled",
      exit_code: -1,
      started_at_ms: 1,
      finished_at_ms: 2
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  async function goToObservatoryTab(label: RegExp) {
    fireEvent.click(screen.getByRole("button", { name: /Observatory/i, pressed: false }));
    fireEvent.click(screen.getByRole("button", { name: label }));
  }

  async function openDevTasksDrawer() {
    fireEvent.click(screen.getByRole("button", { name: /Dev Tasks/i }));
  }

  it("loads initial status and reacts to metrics/commit/hardware events", async () => {
    render(<App />);

    expect(await screen.findByText("global v1")).toBeInTheDocument();
    expect(screen.getByText("active v1")).toBeInTheDocument();
    expect(screen.getByText("Single Buffer: 1")).toBeInTheDocument();
    expect(screen.getByText("Double Buffer: 1")).toBeInTheDocument();

    await goToObservatoryTab(/Tensors/i);
    expect(screen.getByTestId("tensor-map")).toHaveTextContent("tensors-count:1");

    act(() => {
      metricsHandler?.({
        ts_ms: 10,
        loss: 0.9876,
        grad_norm: 0.2,
        grad_scale_factor: 1.0,
        accum_current: 2,
        accum_target: 4,
        version_id: 1,
        fence: null
      });

      hardwareHandler?.({ backend: "simulated-hal-ffi", queue_depth: 3, online: true });

      commitHandler?.({
        version_id: 2,
        parent_version: 1,
        committed_at_ms: 11,
        reason: "atomic_swap_simulated"
      });
    });

    await waitFor(() => {
      expect(screen.getByText("global v2")).toBeInTheDocument();
      expect(screen.getByText("active v2")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Metrics/i, pressed: false }));

    await waitFor(() => {
      expect(screen.getByTestId("metrics-stream")).toHaveTextContent("metrics-count:1");
      expect(screen.getByTestId("metrics-stream")).toHaveTextContent("commits-count:2");
      expect(screen.getByText("backend: simulated-hal-ffi")).toBeInTheDocument();
    });
  });

  it("triggers atomic swap from the header action", async () => {
    render(<App />);
    await screen.findByText("global v1");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Swap$/ }));
    });

    await waitFor(() => {
      expect(triggerAtomicSwapMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Swapping/i })).toBeDisabled();
    });
  });

  it("runs a whitelisted dev task from the bottom drawer", async () => {
    render(<App />);
    await screen.findByText("global v1");

    await openDevTasksDrawer();
    expect(await screen.findByText("Runtime 资源")).toBeInTheDocument();
    expect(screen.getByText("npm run test")).toBeInTheDocument();
    expect(screen.getByText("Cloud GPU Runtime")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /npm run test/i }));
    });

    await waitFor(() => {
      expect(startTaskMock).toHaveBeenCalledWith("npm_test");
      expect(screen.getByText(/#1 npm run test/)).toBeInTheDocument();
    });

    act(() => {
      taskUpdatedHandler?.({
        task_id: 1,
        command_id: "npm_test",
        label: "npm run test",
        resource: "Local CPU Runtime",
        status: "Running",
        exit_code: null,
        started_at_ms: 1,
        finished_at_ms: null
      });
      taskLogHandler?.({
        task_id: 1,
        ts_ms: 2,
        stream: "stdout",
        line: "vitest running"
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Running")).toBeInTheDocument();
      expect(screen.getByText("vitest running")).toBeInTheDocument();
    });
  });

  it("navigates Launchpad → Observatory tabs", async () => {
    render(<App />);
    await screen.findByText("global v1");

    expect(screen.getByRole("heading", { name: "SPTorch Studio 启动台", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("资源与会话")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tensor 可观测/i }));
    expect(screen.getByRole("heading", { name: "Live Evolution Observatory", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("tensor-map")).toHaveTextContent("tensors-count:1");

    fireEvent.click(screen.getByRole("button", { name: /^Launchpad$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Runtime 热切换/i }));
    expect(screen.getByTestId("fence-panel")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Versions/i, pressed: false }));
    expect(screen.getByTestId("version-graph")).toBeInTheDocument();
  });

  it("keeps latest version on commit and handles done fence signal", async () => {
    render(<App />);
    await screen.findByText("global v1");
    fireEvent.click(screen.getByRole("button", { name: /Observatory/i, pressed: false }));

    act(() => {
      commitHandler?.({ version_id: 3, parent_version: 1, committed_at_ms: 12, reason: "commit_1" });
      commitHandler?.({ version_id: 4, parent_version: 3, committed_at_ms: 13, reason: "commit_2" });
      fenceHandler?.({ phase: "Done", progress: 1, queue_depth: 0, message: "done" });
    });

    await waitFor(() => {
      expect(screen.getByText("global v4")).toBeInTheDocument();
      expect(screen.getByText("active v4")).toBeInTheDocument();
      expect(screen.getByTestId("metrics-stream")).toHaveTextContent("commits-count:3");
    });
  });

  it("deduplicates commit timeline by version_id", async () => {
    render(<App />);
    await screen.findByText("global v1");
    fireEvent.click(screen.getByRole("button", { name: /Observatory/i, pressed: false }));

    act(() => {
      commitHandler?.({ version_id: 4, parent_version: 1, committed_at_ms: 13, reason: "commit_2" });
      commitHandler?.({ version_id: 4, parent_version: 1, committed_at_ms: 14, reason: "commit_2_retry" });
    });

    await waitFor(() => {
      expect(screen.getByText("global v4")).toBeInTheDocument();
      expect(screen.getByText("active v4")).toBeInTheDocument();
      expect(screen.getByTestId("metrics-stream")).toHaveTextContent("commits-count:2");
    });
  });

  it("recovers UI swapping state on fence Error signal", async () => {
    render(<App />);
    await screen.findByText("global v1");

    const swapBtn = screen.getByRole("button", { name: /^Swap$/ });
    expect(swapBtn).toBeEnabled();

    await act(async () => {
      fireEvent.click(swapBtn);
    });

    await waitFor(() => {
      expect(triggerAtomicSwapMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Swapping/i })).toBeDisabled();
    });

    act(() => {
      fenceHandler?.({ phase: "Error", progress: 1, queue_depth: 0, message: "swap failed" });
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Swap$/ })).toBeEnabled();
    });
  });

  it("keeps the drawer closed by default and toggles it", async () => {
    render(<App />);
    await screen.findByText("global v1");

    expect(screen.queryByText("Runtime 资源")).not.toBeInTheDocument();

    await openDevTasksDrawer();
    expect(screen.getByText("Runtime 资源")).toBeInTheDocument();

    await openDevTasksDrawer();
    expect(screen.queryByText("Runtime 资源")).not.toBeInTheDocument();
  });

  it("invokes rollback from the Versions tab and surfaces the API error", async () => {
    render(<App />);
    await screen.findByText("global v1");

    await goToObservatoryTab(/Versions/i);
    expect(screen.getByTestId("version-graph")).toHaveTextContent("active:1");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /mock-rollback-to-2/i }));
    });
    await waitFor(() => {
      expect(rollbackToVersionMock).toHaveBeenCalledWith(2);
    });

    rollbackToVersionMock.mockRejectedValueOnce(new Error("version 2 not in chain"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /mock-rollback-to-2/i }));
    });
    await waitFor(() => {
      expect(screen.getByTestId("version-graph")).toHaveTextContent("rollback-error:version 2 not in chain");
    });
  });

  it("loads the History tab, lists session summaries, and selects one", async () => {
    listSessionSummariesMock.mockResolvedValue([
      {
        session_id: 7,
        started_at_ms: 1000,
        ended_at_ms: 5000,
        event_count: 4,
        metrics_count: 2,
        commit_count: 1,
        fence_count: 1,
        min_version: 2,
        max_version: 2,
        last_reason: "step_2"
      }
    ]);
    loadSessionMock.mockResolvedValue({
      summary: {
        session_id: 7,
        started_at_ms: 1000,
        ended_at_ms: 5000,
        event_count: 1,
        metrics_count: 1,
        commit_count: 0,
        fence_count: 0,
        min_version: null,
        max_version: null,
        last_reason: null
      },
      events: [
        {
          session_id: 7,
          seq: 0,
          ts_ms: 1,
          kind: "metrics",
          payload_json: JSON.stringify({
            ts_ms: 1,
            loss: 0.5,
            grad_norm: 0.1,
            grad_scale_factor: 1,
            accum_current: 0,
            accum_target: 4,
            version_id: 1,
            fence: null
          })
        }
      ]
    });

    render(<App />);
    await screen.findByText("global v1");
    await waitFor(() => expect(listSessionSummariesMock).toHaveBeenCalled());

    await goToObservatoryTab(/History/i);
    const sessionBtn = await screen.findByRole("button", { name: /#7/ });

    await act(async () => {
      fireEvent.click(sessionBtn);
    });

    await waitFor(() => {
      expect(loadSessionMock).toHaveBeenCalledWith(7);
      expect(screen.getByText(/Session #7/)).toBeInTheDocument();
      expect(screen.getByTestId("metrics-stream")).toHaveTextContent("metrics-count:1");
    });
  });
});
