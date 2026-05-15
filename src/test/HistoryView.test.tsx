import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import HistoryView from "../pages/HistoryView";
import type { History } from "../hooks/useHistory";
import type { SessionSummaryDto } from "../types";

vi.mock("../components/MetricsStream", () => ({
  default: ({ metrics }: { metrics: unknown[] }) => <div data-testid="mock-metrics">m:{metrics.length}</div>
}));

vi.mock("../components/VersionGraph", () => ({
  default: ({ commits, activeVersion }: { commits: unknown[]; activeVersion?: number | null }) => (
    <div data-testid="mock-version-graph">c:{commits.length} a:{activeVersion ?? "none"}</div>
  )
}));

function summary(id: number, overrides: Partial<SessionSummaryDto> = {}): SessionSummaryDto {
  return {
    session_id: id,
    started_at_ms: id * 1000,
    ended_at_ms: id * 1000 + 5000,
    event_count: 10,
    metrics_count: 5,
    commit_count: 2,
    fence_count: 1,
    min_version: 1,
    max_version: 3,
    last_reason: `reason-${id}`,
    ...overrides
  };
}

function makeHistory(overrides: Partial<History> = {}): History {
  return {
    summaries: [],
    selectedSessionId: null,
    selected: null,
    loadingSummaries: false,
    loadingSession: false,
    error: null,
    refresh: vi.fn().mockResolvedValue(undefined),
    selectSession: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

describe("HistoryView", () => {
  it("renders empty state when no sessions exist and nothing is selected", () => {
    render(<HistoryView history={makeHistory()} />);
    expect(screen.getByText(/暂无历史 session/i)).toBeInTheDocument();
    expect(screen.getByText(/No sessions yet/i)).toBeInTheDocument();
  });

  it("prompts user to pick a session when summaries exist but none selected", () => {
    render(<HistoryView history={makeHistory({ summaries: [summary(1)] })} />);
    expect(screen.getByText(/从左侧选择一个 session/i)).toBeInTheDocument();
  });

  it("loading state appears while fetching session payload", () => {
    render(
      <HistoryView
        history={makeHistory({ summaries: [summary(1)], selectedSessionId: 1, loadingSession: true })}
      />
    );
    expect(screen.getByText(/Loading session\.\.\./i)).toBeInTheDocument();
  });

  it("renders refresh button and surface backend errors", () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    render(<HistoryView history={makeHistory({ error: "backend offline", refresh })} />);
    expect(screen.getByText("backend offline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    expect(refresh).toHaveBeenCalled();
  });

  it("clicking a summary calls selectSession with the right id", () => {
    const selectSession = vi.fn().mockResolvedValue(undefined);
    render(<HistoryView history={makeHistory({ summaries: [summary(1), summary(2)], selectSession })} />);
    fireEvent.click(screen.getByRole("button", { name: /#2/ }));
    expect(selectSession).toHaveBeenCalledWith(2);
  });

  it("renders MetricsStream + VersionGraph + fence log when a session is loaded", () => {
    render(
      <HistoryView
        history={makeHistory({
          summaries: [summary(1)],
          selectedSessionId: 1,
          selected: {
            summary: summary(1),
            metrics: [{ ts_ms: 1, loss: 0.5, grad_norm: 0.1, grad_scale_factor: 1, accum_current: 0, accum_target: 4, version_id: 1, fence: null }],
            commits: [
              { version_id: 1, parent_version: null, committed_at_ms: 1, reason: "bootstrap" },
              { version_id: 2, parent_version: 1, committed_at_ms: 2, reason: "step_2" }
            ],
            fenceEvents: [
              { ts_ms: 5, fence: { phase: "Done", progress: 1, queue_depth: 0, message: "ok" } }
            ]
          }
        })}
      />
    );

    expect(screen.getByTestId("mock-metrics")).toHaveTextContent("m:1");
    expect(screen.getByTestId("mock-version-graph")).toHaveTextContent("c:2 a:3");
    expect(screen.getByText(/Fence events/i)).toBeInTheDocument();
    expect(screen.getByText(/Done/)).toBeInTheDocument();
    expect(screen.getByText(/v1.+v3/i)).toBeInTheDocument();
  });

  it("hides fence log section when there are no fence events", () => {
    render(
      <HistoryView
        history={makeHistory({
          summaries: [summary(1)],
          selectedSessionId: 1,
          selected: {
            summary: summary(1, { fence_count: 0 }),
            metrics: [],
            commits: [],
            fenceEvents: []
          }
        })}
      />
    );
    expect(screen.queryByText(/Fence events/i)).not.toBeInTheDocument();
  });
});
