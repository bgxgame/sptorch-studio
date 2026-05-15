import { AlertTriangle, GitCommit, ShieldAlert, TrendingUp, Zap } from "lucide-react";
import React, { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import type { FenceEvent } from "../hooks/useEvolutionStream";
import { EvolutionMetrics, FenceState, VersionNode } from "../types";

interface Props {
  metrics: EvolutionMetrics[];
  commits: VersionNode[];
  fenceEvents?: FenceEvent[];
}

interface Anomaly {
  ts_ms: number;
  kind: "scale_jump" | "loss_spike";
  ratio: number;
  prev: number;
  curr: number;
}

interface TimelineEntry {
  ts_ms: number;
  kind: "commit" | "fence" | "anomaly";
  label: string;
  detail: string;
  tone: "cyan" | "violet" | "amber" | "rose" | "emerald";
}

const SCALE_JUMP_THRESHOLD = 0.3;
const LOSS_SPIKE_THRESHOLD = 0.5;

function pctChange(prev: number, curr: number): number {
  if (Math.abs(prev) < 1e-8) return 0;
  return Math.abs((curr - prev) / prev);
}

function detectAnomalies(metrics: EvolutionMetrics[]): Anomaly[] {
  if (metrics.length < 2) return [];
  const out: Anomaly[] = [];
  for (let i = 1; i < metrics.length; i++) {
    const prev = metrics[i - 1];
    const curr = metrics[i];
    const scaleRatio = pctChange(prev.grad_scale_factor, curr.grad_scale_factor);
    if (scaleRatio > SCALE_JUMP_THRESHOLD) {
      out.push({
        ts_ms: curr.ts_ms,
        kind: "scale_jump",
        ratio: scaleRatio,
        prev: prev.grad_scale_factor,
        curr: curr.grad_scale_factor
      });
    }
    const lossRatio = pctChange(prev.loss, curr.loss);
    if (lossRatio > LOSS_SPIKE_THRESHOLD && curr.loss > prev.loss) {
      out.push({
        ts_ms: curr.ts_ms,
        kind: "loss_spike",
        ratio: lossRatio,
        prev: prev.loss,
        curr: curr.loss
      });
    }
  }
  return out;
}

function buildTimeline(
  commits: VersionNode[],
  fenceEvents: FenceEvent[],
  anomalies: Anomaly[]
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];

  for (const commit of commits) {
    entries.push({
      ts_ms: commit.committed_at_ms,
      kind: "commit",
      label: `v${commit.version_id}`,
      detail: commit.reason,
      tone: "violet"
    });
  }

  for (const e of fenceEvents) {
    const tone: TimelineEntry["tone"] = e.fence.phase === "Error" ? "rose" : "emerald";
    entries.push({
      ts_ms: e.ts_ms,
      kind: "fence",
      label: e.fence.phase,
      detail: e.fence.message || `queue ${e.fence.queue_depth}`,
      tone
    });
  }

  for (const a of anomalies) {
    const label = a.kind === "scale_jump" ? "scale" : "loss";
    entries.push({
      ts_ms: a.ts_ms,
      kind: "anomaly",
      label: `${label} +${Math.round(a.ratio * 100)}%`,
      detail: `${a.prev.toFixed(4)} → ${a.curr.toFixed(4)}`,
      tone: "amber"
    });
  }

  entries.sort((a, b) => b.ts_ms - a.ts_ms);
  return entries;
}

const TONE_CLASSES: Record<TimelineEntry["tone"], string> = {
  cyan: "border-cyan-400/40 bg-cyan-500/10 text-cyan-200",
  violet: "border-violet-400/40 bg-violet-500/10 text-violet-200",
  amber: "border-amber-400/40 bg-amber-500/10 text-amber-200",
  rose: "border-rose-400/40 bg-rose-500/10 text-rose-200",
  emerald: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
};

function fenceColor(phase: FenceState["phase"]): string {
  return phase === "Error" ? "#fb7185" : "#34d399";
}

export default function MetricsStream({ metrics, commits, fenceEvents = [] }: Props) {
  const chartRef = useRef<HTMLDivElement | null>(null);

  const anomalies = useMemo(() => detectAnomalies(metrics), [metrics]);
  const timeline = useMemo(
    () => buildTimeline(commits, fenceEvents, anomalies),
    [commits, fenceEvents, anomalies]
  );

  const scaleAlert = useMemo(() => anomalies.some((a) => a.kind === "scale_jump"), [anomalies]);
  const latest = metrics[metrics.length - 1];

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = echarts.init(chartRef.current);

    const ts = metrics.map((m) => m.ts_ms);
    const loss = metrics.map((m) => Number(m.loss.toFixed(4)));
    const grad = metrics.map((m) => Number(m.grad_norm.toFixed(4)));
    const scale = metrics.map((m) => Number(m.grad_scale_factor.toFixed(4)));

    const inRange = (val: number) => ts.length > 0 && val >= ts[0] && val <= ts[ts.length - 1];

    const commitMarks = commits
      .filter((c) => inRange(c.committed_at_ms))
      .map((c) => ({
        xAxis: c.committed_at_ms,
        label: { formatter: `v${c.version_id}`, color: "#a78bfa", fontSize: 10 },
        lineStyle: { color: "#a78bfa", type: "dashed" as const, width: 1 }
      }));

    const fenceMarks = fenceEvents
      .filter((e) => inRange(e.ts_ms))
      .map((e) => ({
        xAxis: e.ts_ms,
        label: { formatter: e.fence.phase, color: fenceColor(e.fence.phase), fontSize: 10 },
        lineStyle: { color: fenceColor(e.fence.phase), type: "dotted" as const, width: 1 }
      }));

    const anomalyPoints = anomalies.map((a) => ({
      coord: [a.ts_ms, a.kind === "scale_jump" ? a.curr : a.curr],
      yAxisIndex: a.kind === "scale_jump" ? 1 : 0,
      symbol: "diamond" as const,
      symbolSize: 10,
      itemStyle: { color: "#fbbf24" },
      label: { formatter: a.kind === "scale_jump" ? "scale" : "loss", color: "#fbbf24", fontSize: 10, position: "top" as const }
    }));

    chart.setOption({
      animation: false,
      backgroundColor: "transparent",
      tooltip: { trigger: "axis" },
      legend: { textStyle: { color: "#dbeafe" } },
      grid: { left: 40, right: 16, top: 28, bottom: 28 },
      xAxis: {
        type: "category",
        data: ts,
        axisLabel: { color: "#94a3b8" },
        axisLine: { lineStyle: { color: "#334155" } }
      },
      yAxis: [
        {
          type: "value",
          name: "loss/grad",
          axisLabel: { color: "#94a3b8" },
          splitLine: { lineStyle: { color: "rgba(148,163,184,0.16)" } }
        },
        {
          type: "value",
          name: "scale",
          axisLabel: { color: "#94a3b8" },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: "loss",
          type: "line",
          smooth: true,
          data: loss,
          lineStyle: { width: 2, color: "#67e8f9" },
          markLine: {
            symbol: "none",
            silent: true,
            data: [...commitMarks, ...fenceMarks]
          },
          markPoint: {
            silent: true,
            data: anomalyPoints
          }
        },
        { name: "grad_norm", type: "line", smooth: true, data: grad, lineStyle: { width: 2, color: "#a78bfa" } },
        {
          name: "grad_scale_factor",
          type: "line",
          smooth: true,
          yAxisIndex: 1,
          data: scale,
          lineStyle: { width: 2, color: "#f59e0b" }
        }
      ]
    });

    return () => chart.dispose();
  }, [metrics, commits, fenceEvents, anomalies]);

  const accumPct = latest ? Math.min(100, (latest.accum_current / Math.max(1, latest.accum_target)) * 100) : 0;

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-900/50 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp size={18} className="text-cyan-300" />
          <h2 className="text-sm font-semibold text-slate-100">Metrics Stream</h2>
        </div>
        {scaleAlert && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-300">
            <AlertTriangle size={14} />
            scale_gradients 波动&gt;30%
          </span>
        )}
      </div>

      <div ref={chartRef} className="h-64 w-full" />

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-700/40 bg-slate-950/50 p-3">
          <div className="mb-2 text-xs text-slate-400">梯度累积进度</div>
          <div className="mb-2 text-sm text-slate-200">
            {latest ? `${latest.accum_current} / ${latest.accum_target}` : "0 / 0"}
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800">
            <div className="h-2 rounded-full bg-cyan-400 transition-all" style={{ width: `${accumPct}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-700/40 bg-slate-950/50 p-3">
          <div className="mb-2 text-xs text-slate-400">Anomaly Timeline</div>
          <div className="max-h-32 space-y-1 overflow-auto text-xs text-slate-200">
            {timeline.length === 0 && <div className="text-slate-500">No events yet</div>}
            {timeline.slice(0, 12).map((entry, idx) => {
              const Icon = entry.kind === "commit" ? GitCommit : entry.kind === "fence" ? Zap : ShieldAlert;
              return (
                <div
                  key={`${entry.kind}-${entry.ts_ms}-${idx}`}
                  className={`flex items-center gap-2 rounded-md border px-2 py-1 ${TONE_CLASSES[entry.tone]}`}
                >
                  <Icon size={12} className="shrink-0" />
                  <span className="font-mono text-[11px]">{entry.label}</span>
                  <span className="ml-auto truncate text-[11px] opacity-80">{entry.detail}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}