import { Boxes, Cpu, FolderOpen, GitBranch, HardDrive, LayoutDashboard, Server } from "lucide-react";
import LiveSignals from "../layout/LiveSignals";
import { EvolutionMetrics, HardwareState, LayerPolicy } from "../types";
import type { ObservatoryTab } from "./ObservatoryPage";

interface Props {
  metrics: EvolutionMetrics[];
  hardware: HardwareState | null;
  policies: LayerPolicy[];
  onOpenObservatory: (tab: ObservatoryTab) => void;
}

const templates: Array<{
  title: string;
  description: string;
  tab: ObservatoryTab;
  icon: typeof LayoutDashboard;
}> = [
  {
    title: "Runtime 热切换",
    description: "观察 fence / swap / rollback 的完整阶段。",
    tab: "hardware",
    icon: Cpu
  },
  {
    title: "模型演化图谱",
    description: "追踪 version chain、commit reason 与可回放历史。",
    tab: "versions",
    icon: GitBranch
  },
  {
    title: "Tensor 可观测",
    description: "检查 shape、stride、active/shadow buffer。",
    tab: "tensors",
    icon: Boxes
  }
];

const resources = [
  { name: "Local CPU Runtime", detail: "本地模拟运行时已连接", icon: Cpu },
  { name: "SPTorch HAL Backend", detail: "通过 HAL/FFI 暴露硬件状态", icon: HardDrive }
];

const recentWorkspaces = [{ name: "sptorch-studio", kind: "Desktop IDE", state: "当前工程" }];

export default function LaunchpadPage({ metrics, hardware, policies, onOpenObservatory }: Props) {
  return (
    <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.35fr_0.65fr]">
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
          <div className="mb-3">
            <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-cyan-300">
              <LayoutDashboard size={14} />
              Studio Launchpad
            </div>
            <h2 className="text-lg font-semibold text-slate-100">进入 Observatory</h2>
            <p className="mt-1 text-sm text-slate-400">直接跳转到你要观测的视角：硬件切换、模型版本或 Tensor 布局。</p>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            {templates.map((template) => {
              const Icon = template.icon;
              return (
                <button
                  key={template.title}
                  type="button"
                  onClick={() => onOpenObservatory(template.tab)}
                  className="min-h-28 rounded-lg border border-slate-700/50 bg-slate-950/45 p-3 text-left transition hover:border-cyan-400/50 hover:bg-slate-900/80"
                >
                  <span className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/60 bg-slate-900 text-cyan-200">
                    <Icon size={15} />
                  </span>
                  <div className="text-sm font-semibold text-slate-100">{template.title}</div>
                  <div className="mt-1 text-xs leading-5 text-slate-400">{template.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
          <div className="mb-3 flex items-center gap-2">
            <Server size={18} className="text-emerald-300" />
            <h2 className="text-sm font-semibold text-slate-100">资源与会话</h2>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {resources.map((resource) => {
              const Icon = resource.icon;
              return (
                <div key={resource.name} className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2.5">
                  <div className="mb-2 flex items-center gap-2">
                    <Icon size={15} className="shrink-0 text-cyan-200" />
                    <span className="truncate text-sm font-medium text-slate-100">{resource.name}</span>
                    <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-emerald-200">
                      live
                    </span>
                  </div>
                  <div className="text-xs leading-5 text-slate-400">{resource.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
          <div className="mb-3 flex items-center gap-2">
            <FolderOpen size={18} className="text-cyan-300" />
            <h2 className="text-sm font-semibold text-slate-100">最近工作区</h2>
          </div>

          <div className="space-y-2">
            {recentWorkspaces.map((workspace) => (
              <div key={workspace.name} className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-sm font-medium text-slate-100">{workspace.name}</span>
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">{workspace.state}</span>
                </div>
                <div className="mt-1 text-xs text-slate-400">{workspace.kind}</div>
              </div>
            ))}
          </div>
        </div>

        <LiveSignals metrics={metrics} hardware={hardware} policies={policies} />
      </div>
    </section>
  );
}
