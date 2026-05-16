import { Activity, Boxes, Cpu, GitBranch, History as HistoryIcon, LayoutDashboard } from "lucide-react";
import FencePanel from "../components/FencePanel";
import MetricsStream from "../components/MetricsStream";
import TensorDiffPanel from "../components/TensorDiffPanel";
import TensorMap from "../components/TensorMap";
import VersionGraph from "../components/VersionGraph";
import type { FenceEvent } from "../hooks/useEvolutionStream";
import type { History } from "../hooks/useHistory";
import type { TensorDiff } from "../hooks/useTensorDiff";
import LiveSignals from "../layout/LiveSignals";
import { EngineStatusDto, EvolutionMetrics, FenceState, HardwareState, VersionNode } from "../types";
import HistoryView from "./HistoryView";

export type ObservatoryTab = "metrics" | "versions" | "tensors" | "hardware" | "history";

interface Props {
  activeTab: ObservatoryTab;
  onChangeTab: (tab: ObservatoryTab) => void;
  status: EngineStatusDto | null;
  metrics: EvolutionMetrics[];
  commits: VersionNode[];
  fence: FenceState | null;
  fenceEvents: FenceEvent[];
  hardware: HardwareState | null;
  swapping: boolean;
  onSwap: () => Promise<void> | void;
  onRollback: (targetVersion: number) => Promise<void>;
  rollbackError: string | null;
  history: History;
  tensorDiff: TensorDiff;
}

const tabs: Array<{ id: ObservatoryTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: "metrics", label: "Metrics", icon: Activity },
  { id: "versions", label: "Versions", icon: GitBranch },
  { id: "tensors", label: "Tensors", icon: Boxes },
  { id: "hardware", label: "Hardware", icon: Cpu },
  { id: "history", label: "History", icon: HistoryIcon }
];

export default function ObservatoryPage({
  activeTab,
  onChangeTab,
  status,
  metrics,
  commits,
  fence,
  fenceEvents,
  hardware,
  swapping,
  onSwap,
  onRollback,
  rollbackError,
  history,
  tensorDiff
}: Props) {
  const policies = status?.layer_policies ?? [];

  const body = () => {
    switch (activeTab) {
      case "versions":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
            <VersionGraph
              commits={commits}
              activeVersion={status?.active_version ?? null}
              onRollback={onRollback}
              rollbackError={rollbackError}
            />
            <FactsPanel
              title="Version Operations"
              icon={GitBranch}
              items={[
                ["Active", `v${status?.active_version ?? "-"}`],
                ["Global", `v${status?.global_version ?? "-"}`],
                ["Chain length", String(commits.length)]
              ]}
            />
          </section>
        );
      case "tensors":
        return (
          <section className="grid grid-cols-1 gap-4">
            <TensorMap tensors={status?.tensors ?? []} />
            <TensorDiffPanel tensorDiff={tensorDiff} commits={commits} />
          </section>
        );
      case "hardware":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <FencePanel fence={fence} hardware={hardware} swapping={swapping} onSwap={onSwap} />
            <LiveSignals metrics={metrics} hardware={hardware} policies={policies} />
          </section>
        );
      case "history":
        return <HistoryView history={history} />;
      case "metrics":
      default:
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <MetricsStream metrics={metrics} commits={commits} fenceEvents={fenceEvents} />
            <LiveSignals metrics={metrics} hardware={hardware} policies={policies} />
          </section>
        );
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-700/50 bg-slate-900/50 p-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs transition ${
                active ? "bg-cyan-500/20 text-cyan-100" : "text-slate-300 hover:bg-slate-800/60"
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>
      {body()}
    </div>
  );
}

function FactsPanel({
  title,
  icon: Icon,
  items
}: {
  title: string;
  icon: typeof LayoutDashboard;
  items: Array<[string, string]>;
}) {
  return (
    <section className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={18} className="text-cyan-300" />
        <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {items.map(([label, value]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3 rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs"
          >
            <span className="text-slate-400">{label}</span>
            <span className="truncate text-right font-medium text-slate-100">{value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
