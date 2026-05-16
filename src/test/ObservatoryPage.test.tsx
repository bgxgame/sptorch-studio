import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ObservatoryPage from "../pages/ObservatoryPage";
import type { EngineStatusDto, EvolutionMetrics, VersionNode } from "../types";

vi.mock("../components/VersionGraph", () => ({
  default: ({
    activeVersion,
    rollbackError,
    onRollback
  }: {
    activeVersion?: number | null;
    rollbackError?: string | null;
    onRollback?: (target: number) => void;
  }) => (
    <div data-testid="mock-version-graph">
      <div>active:{activeVersion ?? "none"}</div>
      {rollbackError && <div>err:{rollbackError}</div>}
      <button type="button" onClick={() => onRollback?.(2)}>rollback-2</button>
    </div>
  )
}));

vi.mock("../components/MetricsStream", () => ({
  default: ({ metrics, commits }: { metrics: EvolutionMetrics[]; commits: VersionNode[] }) => (
    <div data-testid="mock-metrics-stream">m:{metrics.length} c:{commits.length}</div>
  )
}));

vi.mock("../components/TensorMap", () => ({
  default: ({ tensors }: { tensors: unknown[] }) => <div data-testid="mock-tensor-map">t:{tensors.length}</div>
}));

vi.mock("../components/FencePanel", () => ({
  default: ({ swapping }: { swapping: boolean }) => (
    <div data-testid="mock-fence-panel">fence:{swapping ? "swap" : "idle"}</div>
  )
}));

function makeStatus(): EngineStatusDto {
  return {
    global_version: 3,
    active_version: 3,
    chain_head: { version_id: 3, parent_version: 2, committed_at_ms: 3, reason: "c3" },
    layer_policies: [{ layer_name: "l", policy: "Single" }],
    tensors: [
      {
        tensor_id: "t0",
        shape: [1],
        strides: [1],
        offset: 0,
        numel: 1,
        dtype: "F32",
        device: "CPU",
        pointers: { active_ptr: "a", shadow_ptr: null, active_version: 1, shadow_version: null }
      }
    ]
  };
}

const defaultProps = {
  status: makeStatus(),
  metrics: [] as EvolutionMetrics[],
  commits: [
    { version_id: 1, parent_version: null, committed_at_ms: 1, reason: "bootstrap" },
    { version_id: 2, parent_version: 1, committed_at_ms: 2, reason: "c2" },
    { version_id: 3, parent_version: 2, committed_at_ms: 3, reason: "c3" }
  ] as VersionNode[],
  fence: null,
  fenceEvents: [] as Array<{ ts_ms: number; fence: { phase: string; progress: number; queue_depth: number; message: string } }>,
  hardware: null,
  swapping: false,
  onSwap: () => undefined,
  onRollback: async () => undefined,
  rollbackError: null as string | null,
  history: {
    summaries: [],
    selectedSessionId: null,
    selected: null,
    loadingSummaries: false,
    loadingSession: false,
    error: null,
    refresh: vi.fn().mockResolvedValue(undefined),
    selectSession: vi.fn().mockResolvedValue(undefined)
  },
  tensorDiff: {
    diff: null,
    fromVersion: null,
    toVersion: null,
    tensorIdFilter: null,
    loading: false,
    error: null,
    setFromVersion: vi.fn(),
    setToVersion: vi.fn(),
    setTensorIdFilter: vi.fn(),
    run: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn()
  }
};

describe("ObservatoryPage", () => {
  it("calls onChangeTab when a tab is pressed", () => {
    const onChangeTab = vi.fn();
    render(
      <ObservatoryPage activeTab="metrics" onChangeTab={onChangeTab} {...defaultProps} />
    );
    fireEvent.click(screen.getByRole("button", { name: /^Tensors$/i }));
    expect(onChangeTab).toHaveBeenCalledWith("tensors");
  });

  it("metrics tab renders MetricsStream + LiveSignals", () => {
    render(<ObservatoryPage activeTab="metrics" onChangeTab={() => undefined} {...defaultProps} />);
    expect(screen.getByTestId("mock-metrics-stream")).toBeInTheDocument();
    expect(screen.getByText("Live Signals")).toBeInTheDocument();
  });

  it("tensors tab renders TensorMap with engine tensors", () => {
    render(<ObservatoryPage activeTab="tensors" onChangeTab={() => undefined} {...defaultProps} />);
    expect(screen.getByTestId("mock-tensor-map")).toHaveTextContent("t:1");
  });

  it("hardware tab renders FencePanel", () => {
    render(<ObservatoryPage activeTab="hardware" onChangeTab={() => undefined} {...defaultProps} />);
    expect(screen.getByTestId("mock-fence-panel")).toHaveTextContent("fence:idle");
  });

  it("versions tab shows facts and threads rollback props to VersionGraph", () => {
    const onRollback = vi.fn().mockResolvedValue(undefined);
    render(
      <ObservatoryPage
        activeTab="versions"
        onChangeTab={() => undefined}
        {...defaultProps}
        onRollback={onRollback}
        rollbackError="boom"
      />
    );

    expect(screen.getByTestId("mock-version-graph")).toHaveTextContent("active:3");
    expect(screen.getByTestId("mock-version-graph")).toHaveTextContent("err:boom");
    expect(screen.getByText("Chain length")).toBeInTheDocument();
    expect(screen.getAllByText(/^v3$/)).not.toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /rollback-2/i }));
    expect(onRollback).toHaveBeenCalledWith(2);
  });

  it("history tab renders the HistoryView body", () => {
    const selectSession = vi.fn().mockResolvedValue(undefined);
    render(
      <ObservatoryPage
        activeTab="history"
        onChangeTab={() => undefined}
        {...defaultProps}
        history={{ ...defaultProps.history, selectSession }}
      />
    );
    expect(screen.getByText(/暂无历史 session/i)).toBeInTheDocument();
    expect(screen.getByText(/Sessions/)).toBeInTheDocument();
  });

  it("marks the active tab with aria-pressed", () => {
    render(<ObservatoryPage activeTab="versions" onChangeTab={() => undefined} {...defaultProps} />);
    expect(screen.getByRole("button", { name: /^Versions$/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Metrics$/i })).toHaveAttribute("aria-pressed", "false");
  });
});
