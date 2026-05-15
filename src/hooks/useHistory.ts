import { useCallback, useEffect, useState } from "react";
import { listSessionSummaries, loadSession } from "../api";
import {
  EvolutionMetrics,
  FenceState,
  RecordedEvent,
  SessionPayloadDto,
  SessionSummaryDto,
  VersionNode
} from "../types";

export interface DecodedSession {
  summary: SessionPayloadDto["summary"];
  metrics: EvolutionMetrics[];
  commits: VersionNode[];
  fenceEvents: Array<{ ts_ms: number; fence: FenceState }>;
}

export interface History {
  summaries: SessionSummaryDto[];
  selectedSessionId: number | null;
  selected: DecodedSession | null;
  loadingSummaries: boolean;
  loadingSession: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectSession: (id: number) => Promise<void>;
}

function decodePayload<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function decodeSession(payload: SessionPayloadDto): DecodedSession {
  const metrics: EvolutionMetrics[] = [];
  const commits: VersionNode[] = [];
  const fenceEvents: Array<{ ts_ms: number; fence: FenceState }> = [];

  for (const event of payload.events as RecordedEvent[]) {
    switch (event.kind) {
      case "metrics": {
        const m = decodePayload<EvolutionMetrics>(event.payload_json);
        if (m) metrics.push(m);
        break;
      }
      case "version_commit": {
        const v = decodePayload<VersionNode>(event.payload_json);
        if (v) commits.push(v);
        break;
      }
      case "fence": {
        const f = decodePayload<FenceState>(event.payload_json);
        if (f) fenceEvents.push({ ts_ms: event.ts_ms, fence: f });
        break;
      }
      case "hardware":
      default:
        break;
    }
  }

  return { summary: payload.summary, metrics, commits, fenceEvents };
}

export function useHistory(): History {
  const [summaries, setSummaries] = useState<SessionSummaryDto[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [selected, setSelected] = useState<DecodedSession | null>(null);
  const [loadingSummaries, setLoadingSummaries] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadingSummaries(true);
    setError(null);
    try {
      const next = await listSessionSummaries();
      setSummaries(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSummaries(false);
    }
  }, []);

  const selectSession = useCallback(async (id: number) => {
    setSelectedSessionId(id);
    setLoadingSession(true);
    setError(null);
    try {
      const payload = await loadSession(id);
      setSelected(decodeSession(payload));
    } catch (err) {
      setSelected(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    summaries,
    selectedSessionId,
    selected,
    loadingSummaries,
    loadingSession,
    error,
    refresh,
    selectSession
  };
}
