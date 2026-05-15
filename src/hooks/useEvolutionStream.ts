import { useEffect, useState } from "react";
import {
  getEngineStatus,
  onFence,
  onHardware,
  onMetrics,
  onVersionCommit,
  startEvolutionStream
} from "../api";
import { EngineStatusDto, EvolutionMetrics, FenceState, HardwareState, VersionNode } from "../types";

export interface FenceEvent {
  ts_ms: number;
  fence: FenceState;
}

export interface EvolutionStream {
  status: EngineStatusDto | null;
  metrics: EvolutionMetrics[];
  commits: VersionNode[];
  fence: FenceState | null;
  fenceEvents: FenceEvent[];
  hardware: HardwareState | null;
  swapping: boolean;
  setSwapping: (v: boolean) => void;
}

const FENCE_HISTORY_CAP = 64;

export function useEvolutionStream(): EvolutionStream {
  const [status, setStatus] = useState<EngineStatusDto | null>(null);
  const [metrics, setMetrics] = useState<EvolutionMetrics[]>([]);
  const [commits, setCommits] = useState<VersionNode[]>([]);
  const [fence, setFence] = useState<FenceState | null>(null);
  const [fenceEvents, setFenceEvents] = useState<FenceEvent[]>([]);
  const [hardware, setHardware] = useState<HardwareState | null>(null);
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    let unlistenMetrics: (() => void) | undefined;
    let unlistenCommit: (() => void) | undefined;
    let unlistenFence: (() => void) | undefined;
    let unlistenHardware: (() => void) | undefined;

    (async () => {
      const s = await getEngineStatus();
      setStatus(s);
      if (s.chain_head) setCommits([s.chain_head]);

      await startEvolutionStream();

      unlistenMetrics = await onMetrics((m) => {
        setMetrics((prev) => [...prev.slice(-239), m]);
      });

      unlistenCommit = await onVersionCommit((v) => {
        setCommits((prev) => {
          const next = prev.filter((x) => x.version_id !== v.version_id);
          return [...next.slice(-31), v];
        });
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                global_version: Math.max(prev.global_version, v.version_id),
                active_version: v.version_id,
                chain_head: v
              }
            : prev
        );
      });

      unlistenFence = await onFence((f) => {
        setFence(f);
        setFenceEvents((prev) => {
          const last = prev.at(-1);
          if (last && last.fence.phase === f.phase && last.fence.message === f.message) {
            return prev;
          }
          const next = [...prev, { ts_ms: Date.now(), fence: f }];
          return next.length > FENCE_HISTORY_CAP ? next.slice(next.length - FENCE_HISTORY_CAP) : next;
        });
        if (f.phase === "Done" || f.phase === "Error") {
          setSwapping(false);
        }
      });

      unlistenHardware = await onHardware((h) => {
        setHardware(h);
      });
    })();

    return () => {
      unlistenMetrics?.();
      unlistenCommit?.();
      unlistenFence?.();
      unlistenHardware?.();
    };
  }, []);

  return { status, metrics, commits, fence, fenceEvents, hardware, swapping, setSwapping };
}
