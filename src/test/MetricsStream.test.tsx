import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MetricsStream from "../components/MetricsStream";
import type { EvolutionMetrics } from "../types";

vi.mock("echarts", () => {
  const setOption = vi.fn();
  const dispose = vi.fn();
  return {
    init: vi.fn(() => ({ setOption, dispose }))
  };
});

function metric(ts: number, loss: number, scale: number): EvolutionMetrics {
  return {
    ts_ms: ts,
    loss,
    grad_norm: 0.1,
    grad_scale_factor: scale,
    accum_current: ts,
    accum_target: 4,
    version_id: 1,
    fence: null
  };
}

describe("MetricsStream", () => {
  it("shows accumulation and scale warning when fluctuation exceeds threshold", () => {
    render(
      <MetricsStream
        metrics={[metric(1, 1.2, 1.0), metric(2, 1.1, 1.5)]}
        commits={[]}
      />
    );

    expect(screen.getByText("2 / 4")).toBeInTheDocument();
    expect(screen.getByText(/scale_gradients 波动/i)).toBeInTheDocument();
  });

  it("renders an empty timeline when there is nothing to show", () => {
    render(<MetricsStream metrics={[]} commits={[]} />);
    expect(screen.getByText(/No events yet/i)).toBeInTheDocument();
  });

  it("merges commit + fence + anomaly entries newest first into the timeline", () => {
    render(
      <MetricsStream
        metrics={[metric(1, 1.0, 1.0), metric(2, 2.0, 1.0)]}
        commits={[
          { version_id: 2, parent_version: 1, committed_at_ms: 5, reason: "step_2" }
        ]}
        fenceEvents={[
          { ts_ms: 6, fence: { phase: "Done", progress: 1, queue_depth: 0, message: "ok" } }
        ]}
      />
    );

    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText(/^loss \+\d+%$/)).toBeInTheDocument();
  });

  it("flags scale jumps as anomalies even without fence events", () => {
    render(
      <MetricsStream
        metrics={[metric(1, 1.0, 1.0), metric(2, 1.0, 2.0)]}
        commits={[]}
      />
    );
    expect(screen.getByText(/^scale \+\d+%$/)).toBeInTheDocument();
  });
});
