import {
  Activity,
  Boxes,
  BrainCircuit,
  Cable,
  CircleDot,
  CloudUpload,
  Cpu,
  FolderOpen,
  GitBranch,
  HardDrive,
  Layers3,
  LayoutDashboard,
  Plus,
  Play,
  PlugZap,
  Radar,
  Server,
  TerminalSquare,
  Wrench
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  getEngineStatus,
  onFence,
  onHardware,
  onMetrics,
  onVersionCommit,
  startEvolutionStream,
  triggerAtomicSwap
} from "./api";
import AutogradVersionGraph from "./components/AutogradVersionGraph";
import HardwareFencePanel from "./components/HardwareFencePanel";
import MemorySnapshotPanel from "./components/MemorySnapshotPanel";
import VersionedDashboard from "./components/VersionedDashboard";
import { EngineStatusDto, EvolutionMetrics, FenceState, HardwareState, VersionNode } from "./types";

type WorkspaceSectionId =
  | "workspace"
  | "model-lab"
  | "runtime"
  | "observability"
  | "tensor"
  | "version"
  | "toolchain"
  | "deployments";

const workspaceSections = [
  {
    id: "workspace",
    label: "Workspace",
    headline: "SPTorch Studio 启动台",
    summary: "从模板创建工程、连接 Runtime、启动训练、观测模型演化。",
    icon: LayoutDashboard,
    state: "home"
  },
  {
    id: "model-lab",
    label: "Model Lab",
    headline: "Model Lab 工作区",
    summary: "规划训练任务、对比实验指标，并追踪模型演化产物。",
    icon: BrainCircuit,
    state: "planned"
  },
  {
    id: "runtime",
    label: "Runtime Center",
    headline: "Runtime Center",
    summary: "检查 backend health、queue depth、hardware fence 和 hot swap 流程。",
    icon: Cpu,
    state: "live"
  },
  {
    id: "observability",
    label: "Observability",
    headline: "Observability Console",
    summary: "跟踪 metrics、异常、时间线事件和 Runtime signals。",
    icon: Radar,
    state: "live"
  },
  {
    id: "tensor",
    label: "Tensor Inspector",
    headline: "Tensor Inspector",
    summary: "检查 Tensor layout、device placement、active/shadow buffer 状态。",
    icon: Boxes,
    state: "live"
  },
  {
    id: "version",
    label: "Version Graph",
    headline: "Version Graph",
    summary: "追踪模型 version lineage、commit reason 和可回放历史。",
    icon: GitBranch,
    state: "live"
  },
  {
    id: "toolchain",
    label: "Toolchain",
    headline: "Toolchain Manager",
    summary: "验证 SDK、backend、CLI 和 Runtime 环境就绪状态。",
    icon: Wrench,
    state: "planned"
  },
  {
    id: "deployments",
    label: "Deployments",
    headline: "Deployment Hub",
    summary: "准备 staged deploy、Runtime promotion、rollback 和 release tracking。",
    icon: CloudUpload,
    state: "planned"
  }
] satisfies Array<{
  id: WorkspaceSectionId;
  label: string;
  headline: string;
  summary: string;
  icon: typeof LayoutDashboard;
  state: "home" | "live" | "planned";
}>;

const studioTemplates = [
  {
    title: "训练实验室",
    description: "训练任务、metrics、checkpoint 与实验对比入口。",
    target: "model-lab",
    icon: BrainCircuit,
    status: "planned"
  },
  {
    title: "Runtime 热切换",
    description: "围绕 fence、swap、rollback 的运行时控制台。",
    target: "runtime",
    icon: Cpu,
    status: "live"
  },
  {
    title: "Tensor 可观测",
    description: "检查 shape、stride、active/shadow buffer。",
    target: "tensor",
    icon: Boxes,
    status: "live"
  },
  {
    title: "模型演化图谱",
    description: "追踪 version chain、commit reason 与回放历史。",
    target: "version",
    icon: GitBranch,
    status: "live"
  },
  {
    title: "部署工作流",
    description: "staging、promotion、rollback 的发布路径。",
    target: "deployments",
    icon: CloudUpload,
    status: "planned"
  },
  {
    title: "Toolchain Doctor",
    description: "检查 SDK、backend、agent 和本地环境。",
    target: "toolchain",
    icon: Wrench,
    status: "planned"
  }
] satisfies Array<{
  title: string;
  description: string;
  target: WorkspaceSectionId;
  icon: typeof LayoutDashboard;
  status: "live" | "planned";
}>;

const runtimeResources = [
  { name: "Local CPU Runtime", detail: "本地模拟运行时已连接", status: "live", icon: Cpu },
  { name: "SPTorch HAL Backend", detail: "通过 HAL/FFI 暴露硬件状态", status: "live", icon: HardDrive },
  { name: "Remote Runtime Agent", detail: "远程训练与推理会话", status: "planned", icon: Server },
  { name: "Cloud GPU Runtime", detail: "云 GPU / 多节点任务抽象", status: "planned", icon: PlugZap }
] satisfies Array<{
  name: string;
  detail: string;
  status: "live" | "planned";
  icon: typeof LayoutDashboard;
}>;

const recentWorkspaces = [
  { name: "sptorch-studio", kind: "Desktop IDE", state: "当前工程" },
  { name: "versioned-tensor-lab", kind: "Model Evolution", state: "模板" },
  { name: "runtime-swap-demo", kind: "Runtime Observatory", state: "模板" }
];

export default function App() {
  const [activeSection, setActiveSection] = useState<WorkspaceSectionId>("workspace");
  const [status, setStatus] = useState<EngineStatusDto | null>(null);
  const [metrics, setMetrics] = useState<EvolutionMetrics[]>([]);
  const [commits, setCommits] = useState<VersionNode[]>([]);
  const [fence, setFence] = useState<FenceState | null>(null);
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

  const policyStats = useMemo(() => {
    const policies = status?.layer_policies ?? [];
    const single = policies.filter((p) => p.policy === "Single").length;
    const double = policies.filter((p) => p.policy === "Double").length;
    return { single, double, total: policies.length };
  }, [status]);

  const latestMetric = metrics.at(-1);
  const runtimeOnline = hardware?.online ?? true;
  const activeSectionConfig = workspaceSections.find((item) => item.id === activeSection) ?? workspaceSections[0];
  const ActiveSectionIcon = activeSectionConfig.icon;
  const swapControl = (
    <HardwareFencePanel
      fence={fence}
      hardware={hardware}
      swapping={swapping}
      onSwap={async () => {
        setSwapping(true);
        await triggerAtomicSwap();
      }}
    />
  );
  const liveSignals = (
    <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Activity size={18} className="text-amber-300" />
        <h2 className="text-sm font-semibold text-slate-100">Live Signals</h2>
      </div>

      <div className="grid grid-cols-1 gap-2 text-xs md:grid-cols-3 xl:grid-cols-1">
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2 text-slate-300">
          <div className="mb-1 flex items-center gap-1 text-slate-400">
            <Layers3 size={13} /> UpdatePolicy
          </div>
          <div>Single Buffer: {policyStats.single}</div>
          <div>Double Buffer: {policyStats.double}</div>
        </div>
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2 text-slate-300">
          <div className="mb-1 flex items-center gap-1 text-slate-400">
            <Activity size={13} /> Metrics Stream
          </div>
          <div>samples: {metrics.length}</div>
          <div>latest loss: {latestMetric?.loss?.toFixed(4) ?? "-"}</div>
        </div>
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2 text-slate-300">
          <div className="mb-1 text-slate-400">Hardware</div>
          <div>backend: {hardware?.backend ?? "simulated-hal-ffi"}</div>
          <div>online: {String(runtimeOnline)}</div>
        </div>
      </div>
    </div>
  );

  const renderWorkspaceBody = () => {
    switch (activeSection) {
      case "model-lab":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[0.95fr_1.05fr]">
            <WorkspacePlanPanel
              title="Model Run Queue"
              icon={BrainCircuit}
              items={[
                ["Training", "ready for command bus"],
                ["Experiment Diff", `${commits.length} version nodes tracked`],
                ["Artifacts", "checkpoint registry planned"]
              ]}
            />
            <VersionedDashboard metrics={metrics} commits={commits} />
          </section>
        );
      case "runtime":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[0.85fr_1.15fr]">
            {liveSignals}
            {swapControl}
          </section>
        );
      case "observability":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <VersionedDashboard metrics={metrics} commits={commits} />
            {liveSignals}
          </section>
        );
      case "tensor":
        return (
          <section className="grid grid-cols-1 gap-4">
            <MemorySnapshotPanel tensors={status?.tensors ?? []} />
          </section>
        );
      case "version":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
            <AutogradVersionGraph commits={commits} />
            <WorkspacePlanPanel
              title="Version Operations"
              icon={GitBranch}
              items={[
                ["Active", `v${status?.active_version ?? "-"}`],
                ["Global", `v${status?.global_version ?? "-"}`],
                ["Rollback", "planned runtime command"]
              ]}
            />
          </section>
        );
      case "toolchain":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
            <WorkspacePlanPanel
              title="Toolchain Doctor"
              icon={Wrench}
              items={[
                ["Tauri Desktop", "configured"],
                ["SPTorch SDK", "git dependency"],
                ["Runtime Agent", "planned"]
              ]}
            />
            {liveSignals}
          </section>
        );
      case "deployments":
        return (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
            <WorkspacePlanPanel
              title="Deployment Pipeline"
              icon={CloudUpload}
              items={[
                ["Staging", "planned"],
                ["Hot Swap", "simulated"],
                ["Rollback", "planned"]
              ]}
            />
            {swapControl}
          </section>
        );
      case "workspace":
      default:
        return (
          <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.35fr_0.65fr]">
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-cyan-300">
                        <LayoutDashboard size={14} />
                        Studio Launchpad
                      </div>
                      <h2 className="text-lg font-semibold text-slate-100">从模板启动 AI 工程</h2>
                      <p className="mt-1 text-sm text-slate-400">学习 Lightning Studios 的启动体验，但围绕 SPTorch Runtime、Tensor 和模型演化展开。</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSection("model-lab")}
                        className="inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100"
                      >
                        <Plus size={14} />
                        新建 Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection("workspace")}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-xs text-slate-200"
                      >
                        <FolderOpen size={14} />
                        打开工程
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection("runtime")}
                        className="inline-flex items-center gap-2 rounded-md border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100"
                      >
                        <Cable size={14} />
                        连接 Runtime
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-3">
                    {studioTemplates.map((template) => {
                      const Icon = template.icon;
                      return (
                        <button
                          key={template.title}
                          type="button"
                          onClick={() => setActiveSection(template.target)}
                          className="min-h-28 rounded-lg border border-slate-700/50 bg-slate-950/45 p-3 text-left transition hover:border-cyan-400/50 hover:bg-slate-900/80"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/60 bg-slate-900 text-cyan-200">
                              <Icon size={15} />
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] ${
                                template.status === "live"
                                  ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                                  : "border-slate-600 bg-slate-800/50 text-slate-400"
                              }`}
                            >
                              {template.status}
                            </span>
                          </div>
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
                    {runtimeResources.map((resource) => {
                      const Icon = resource.icon;
                      return (
                        <div key={resource.name} className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2.5">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Icon size={15} className="shrink-0 text-cyan-200" />
                              <span className="truncate text-sm font-medium text-slate-100">{resource.name}</span>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] ${
                                resource.status === "live" ? "bg-emerald-500/10 text-emerald-200" : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {resource.status}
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
                      <button
                        key={workspace.name}
                        type="button"
                        onClick={() => setActiveSection("workspace")}
                        className="w-full rounded-md border border-slate-700/40 bg-slate-950/50 p-2.5 text-left transition hover:border-cyan-400/40"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-sm font-medium text-slate-100">{workspace.name}</span>
                          <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">{workspace.state}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-400">{workspace.kind}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {liveSignals}
              </div>
            </section>
        );
    }
  };

  return (
    <main className="grid min-h-full w-full grid-cols-1 gap-3 p-2 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-3 rounded-lg border border-slate-700/50 bg-[var(--panel)] p-3">
        <div className="border-b border-slate-700/50 pb-3">
          <div className="text-lg font-semibold text-slate-100">SPTorch Studio</div>
          <div className="mt-1 text-xs uppercase tracking-[0.24em] text-cyan-300">AI IDE Platform</div>
        </div>

        <nav className="space-y-1">
          {workspaceSections.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection;
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveSection(item.id)}
                className={`flex w-full items-center gap-2 rounded-md border px-2 py-2 text-left text-sm transition ${
                  active
                    ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                    : "border-transparent text-slate-300 hover:border-slate-700/60 hover:bg-slate-900/60"
                }`}
              >
                <Icon size={16} />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    item.state === "live" ? "bg-emerald-300" : item.state === "home" ? "bg-cyan-300" : "bg-slate-600"
                  }`}
                />
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-lg border border-slate-700/50 bg-slate-950/50 p-3 text-xs text-slate-300">
          <div className="mb-2 flex items-center gap-2 text-slate-400">
            <Cable size={14} />
            Runtime Link
          </div>
          <div className="flex items-center gap-2">
            <CircleDot size={12} className={runtimeOnline ? "text-emerald-300" : "text-rose-300"} />
            <span>{runtimeOnline ? "online" : "offline"}</span>
          </div>
          <div className="mt-1 truncate text-slate-400">runtime backend: {hardware?.backend ?? "simulated-hal-ffi"}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col gap-3">
        <header className="rounded-lg border border-slate-700/50 bg-[var(--panel)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-cyan-300">
                <ActiveSectionIcon size={14} />
                {activeSectionConfig.label}
              </div>
              <h1 className="text-xl font-semibold text-slate-100">{activeSectionConfig.headline}</h1>
              <p className="mt-1 text-sm text-slate-400">{activeSectionConfig.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-cyan-400/40 bg-cyan-500/10 px-2 py-1 text-cyan-200">
                global v{status?.global_version ?? "-"}
              </span>
              <span className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2 py-1 text-violet-200">
                active v{status?.active_version ?? "-"}
              </span>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-1 text-emerald-200">
                layers {policyStats.total}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveSection("runtime")}
              className="inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100"
            >
              <Play size={14} />
              Run
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("observability")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-xs text-slate-200"
            >
              <TerminalSquare size={14} />
              Console
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("toolchain")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-xs text-slate-200"
            >
              <Wrench size={14} />
              Doctor
            </button>
          </div>
        </header>

        {renderWorkspaceBody()}
      </div>
    </main>
  );
}

function WorkspacePlanPanel({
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
          <div key={label} className="flex items-center justify-between gap-3 rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs">
            <span className="text-slate-400">{label}</span>
            <span className="truncate text-right font-medium text-slate-100">{value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
