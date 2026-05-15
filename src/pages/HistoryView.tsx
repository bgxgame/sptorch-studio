import { History as HistoryIcon, RefreshCw } from "lucide-react";
import MetricsStream from "../components/MetricsStream";
import VersionGraph from "../components/VersionGraph";
import type { History } from "../hooks/useHistory";
import type { SessionSummaryDto } from "../types";

interface Props {
  history: History;
}

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleString();
}

function fmtDuration(start: number, end: number | null | undefined): string {
  if (end == null) return "live";
  const sec = Math.max(0, Math.round((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export default function HistoryView({ history }: Props) {
  const { summaries, selectedSessionId, selected, loadingSummaries, loadingSession, error, refresh, selectSession } = history;

  return (
    <section className="grid grid-cols-1 gap-3 xl:grid-cols-[260px_minmax(0,1fr)]">
      <SessionList
        summaries={summaries}
        selectedSessionId={selectedSessionId}
        loading={loadingSummaries}
        error={error}
        onRefresh={refresh}
        onSelect={selectSession}
      />

      <div className="space-y-3">
        {!selected && !loadingSession && (
          <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
            {summaries.length === 0
              ? "暂无历史 session — 点击 Swap 或等 metrics 流动后即可记录"
              : "从左侧选择一个 session 查看回放"}
          </div>
        )}

        {loadingSession && (
          <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
            Loading session...
          </div>
        )}

        {selected && (
          <>
            <SessionHeader summary={selected.summary} fenceCount={selected.fenceEvents.length} />
            <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.2fr_0.8fr]">
              <MetricsStream
                metrics={selected.metrics}
                commits={selected.commits}
                fenceEvents={selected.fenceEvents}
              />
              <VersionGraph
                commits={selected.commits}
                activeVersion={selected.summary.max_version ?? null}
              />
            </section>
            <FenceLog events={selected.fenceEvents} />
          </>
        )}
      </div>
    </section>
  );
}

function SessionList({
  summaries,
  selectedSessionId,
  loading,
  error,
  onRefresh,
  onSelect
}: {
  summaries: SessionSummaryDto[];
  selectedSessionId: number | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onSelect: (id: number) => Promise<void>;
}) {
  return (
    <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
      <div className="mb-3 flex items-center gap-2">
        <HistoryIcon size={18} className="text-cyan-300" />
        <h2 className="text-sm font-semibold text-slate-100">Sessions</h2>
        <button
          type="button"
          onClick={() => onRefresh()}
          disabled={loading}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-700/60 bg-slate-950/50 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-900 disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {error && <div className="mb-2 rounded-md border border-rose-400/40 bg-rose-500/10 p-2 text-[11px] text-rose-200">{error}</div>}

      <div className="max-h-[480px] space-y-1 overflow-auto pr-1">
        {summaries.length === 0 && !loading && (
          <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-[11px] text-slate-500">
            No sessions yet.
          </div>
        )}

        {summaries.map((summary) => {
          const active = summary.session_id === selectedSessionId;
          return (
            <button
              key={summary.session_id}
              type="button"
              onClick={() => onSelect(summary.session_id)}
              aria-pressed={active}
              className={`w-full rounded-md border px-2 py-2 text-left text-[11px] transition ${
                active
                  ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                  : "border-slate-700/40 bg-slate-950/50 text-slate-300 hover:border-slate-600 hover:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono">#{summary.session_id}</span>
                <span className="text-slate-500">{fmtDuration(summary.started_at_ms, summary.ended_at_ms)}</span>
              </div>
              <div className="mt-1 truncate text-slate-400">{fmtTime(summary.started_at_ms)}</div>
              <div className="mt-1 flex items-center gap-2 text-slate-500">
                <span>m {summary.metrics_count}</span>
                <span>·</span>
                <span>v {summary.commit_count}</span>
                <span>·</span>
                <span>f {summary.fence_count}</span>
              </div>
              {summary.last_reason && <div className="mt-1 truncate text-slate-500">last: {summary.last_reason}</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SessionHeader({ summary, fenceCount }: { summary: SessionSummaryDto; fenceCount: number }) {
  return (
    <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-[0.22em] text-cyan-300">Session #{summary.session_id}</div>
          <div className="mt-1 text-sm text-slate-200">
            {fmtTime(summary.started_at_ms)} · {fmtDuration(summary.started_at_ms, summary.ended_at_ms)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded-full border border-cyan-400/40 bg-cyan-500/10 px-2 py-1 text-cyan-200">
            metrics {summary.metrics_count}
          </span>
          <span className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2 py-1 text-violet-200">
            commits {summary.commit_count}
          </span>
          <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-amber-200">
            fence {fenceCount}
          </span>
          {summary.min_version != null && summary.max_version != null && (
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-1 text-emerald-200">
              v{summary.min_version}–v{summary.max_version}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function FenceLog({ events }: { events: Array<{ ts_ms: number; fence: { phase: string; message: string; queue_depth: number } }> }) {
  if (events.length === 0) return null;
  return (
    <section className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
      <h3 className="mb-2 text-sm font-semibold text-slate-100">Fence events</h3>
      <ul className="max-h-48 space-y-1 overflow-auto pr-1 text-[11px]">
        {events.map((e, idx) => (
          <li
            key={idx}
            className="flex items-center gap-3 rounded-md border border-slate-700/40 bg-slate-950/50 px-2 py-1 text-slate-300"
          >
            <span className="w-32 shrink-0 text-slate-500">{fmtTime(e.ts_ms)}</span>
            <span className="w-20 shrink-0 font-mono text-cyan-200">{e.fence.phase}</span>
            <span className="w-16 shrink-0 text-slate-500">queue {e.fence.queue_depth}</span>
            <span className="truncate text-slate-200">{e.fence.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
