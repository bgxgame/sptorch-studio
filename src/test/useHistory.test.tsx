import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const listSessionSummariesMock = vi.fn();
const loadSessionMock = vi.fn();

vi.mock("../api", () => ({
  listSessionSummaries: (...args: unknown[]) => listSessionSummariesMock(...args),
  loadSession: (...args: unknown[]) => loadSessionMock(...args)
}));

import { decodeSession, useHistory } from "../hooks/useHistory";

describe("decodeSession", () => {
  it("buckets payloads by kind and ignores junk JSON", () => {
    const decoded = decodeSession({
      summary: {
        session_id: 1,
        started_at_ms: 1,
        ended_at_ms: 10,
        event_count: 5,
        metrics_count: 2,
        commit_count: 1,
        fence_count: 1,
        min_version: 2,
        max_version: 2,
        last_reason: "step_2"
      },
      events: [
        {
          session_id: 1,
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
        },
        {
          session_id: 1,
          seq: 1,
          ts_ms: 2,
          kind: "version_commit",
          payload_json: JSON.stringify({
            version_id: 2,
            parent_version: 1,
            committed_at_ms: 2,
            reason: "step_2"
          })
        },
        {
          session_id: 1,
          seq: 2,
          ts_ms: 3,
          kind: "fence",
          payload_json: JSON.stringify({
            phase: "Done",
            progress: 1,
            queue_depth: 0,
            message: "ok"
          })
        },
        {
          session_id: 1,
          seq: 3,
          ts_ms: 4,
          kind: "hardware",
          payload_json: JSON.stringify({ backend: "x", queue_depth: 0, online: true })
        },
        {
          session_id: 1,
          seq: 4,
          ts_ms: 5,
          kind: "metrics",
          payload_json: "{not-json"
        }
      ]
    });

    expect(decoded.metrics).toHaveLength(1);
    expect(decoded.metrics[0].loss).toBe(0.5);
    expect(decoded.commits).toHaveLength(1);
    expect(decoded.commits[0].version_id).toBe(2);
    expect(decoded.fenceEvents).toHaveLength(1);
    expect(decoded.fenceEvents[0].fence.phase).toBe("Done");
  });
});

describe("useHistory", () => {
  beforeEach(() => {
    listSessionSummariesMock.mockResolvedValue([
      {
        session_id: 2,
        started_at_ms: 200,
        ended_at_ms: null,
        event_count: 0,
        metrics_count: 0,
        commit_count: 0,
        fence_count: 0,
        min_version: null,
        max_version: null,
        last_reason: null
      },
      {
        session_id: 1,
        started_at_ms: 100,
        ended_at_ms: 150,
        event_count: 3,
        metrics_count: 1,
        commit_count: 1,
        fence_count: 1,
        min_version: 2,
        max_version: 2,
        last_reason: "step_2"
      }
    ]);
    loadSessionMock.mockResolvedValue({
      summary: {
        session_id: 1,
        started_at_ms: 100,
        ended_at_ms: 150,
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
          session_id: 1,
          seq: 0,
          ts_ms: 1,
          kind: "metrics",
          payload_json: JSON.stringify({
            ts_ms: 1,
            loss: 0.9,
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
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("loads summaries on mount and exposes refresh()", async () => {
    const { result } = renderHook(() => useHistory());
    await waitFor(() => expect(result.current.summaries).toHaveLength(2));
    expect(listSessionSummariesMock).toHaveBeenCalledTimes(1);

    listSessionSummariesMock.mockResolvedValueOnce([]);
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.summaries).toEqual([]);
  });

  it("selectSession sets selectedSessionId, decodes events, and toggles loadingSession", async () => {
    const { result } = renderHook(() => useHistory());
    await waitFor(() => expect(result.current.summaries).toHaveLength(2));

    await act(async () => {
      await result.current.selectSession(1);
    });

    expect(result.current.selectedSessionId).toBe(1);
    expect(result.current.selected?.metrics).toHaveLength(1);
    expect(loadSessionMock).toHaveBeenCalledWith(1);
    expect(result.current.loadingSession).toBe(false);
  });

  it("captures errors from listSessionSummaries", async () => {
    listSessionSummariesMock.mockRejectedValueOnce(new Error("backend offline"));
    const { result } = renderHook(() => useHistory());
    await waitFor(() => expect(result.current.error).toBe("backend offline"));
    expect(result.current.summaries).toEqual([]);
  });

  it("clears selected payload and surfaces error when loadSession fails", async () => {
    loadSessionMock.mockRejectedValueOnce(new Error("session 7 not found"));
    const { result } = renderHook(() => useHistory());
    await waitFor(() => expect(result.current.summaries).toHaveLength(2));

    await act(async () => {
      await result.current.selectSession(7);
    });

    expect(result.current.selectedSessionId).toBe(7);
    expect(result.current.selected).toBeNull();
    expect(result.current.error).toBe("session 7 not found");
  });
});
