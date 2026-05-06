import {
  Activity,
  Boxes,
  BrainCircuit,
  Cable,
  CircleDot,
  CloudUpload,
  Cpu,
  GitBranch,
  Layers3,
  LayoutDashboard,
  Play,
  Radar,
  Route,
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

const workspaceSections = [
  { label: "Workspace", icon: LayoutDashboard, state: "home" },
  { label: "Model Lab", icon: BrainCircuit, state: "planned" },
  { label: "Runtime Center", icon: Cpu, state: "live" },
  { label: "Observability", icon: Radar, state: "live" },
  { label: "Tensor Inspector", icon: Boxes, state: "live" },
  { label: "Version Graph", icon: GitBranch, state: "live" },
  { label: "Toolchain", icon: Wrench, state: "planned" },
  { label: "Deployments", icon: CloudUpload, state: "planned" }
];

const lifecycle = [
  { label: "Project", value: "sptorch-studio", icon: LayoutDashboard },
  { label: "Train", value: "ready", icon: BrainCircuit },
  { label: "Observe", value: "streaming", icon: Radar },
  { label: "Evolve", value: "versioned", icon: Route },
  { label: "Deploy", value: "staged", icon: CloudUpload }
];

export default function App() {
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

  return (
    <main className="mx-auto grid min-h-full max-w-[1800px] grid-cols-1 gap-4 p-4 lg:grid-cols-[260px_1fr]">
      <aside className="flex flex-col gap-3 rounded-lg border border-slate-700/50 bg-[var(--panel)] p-3">
        <div className="border-b border-slate-700/50 pb-3">
          <div className="text-lg font-semibold text-slate-100">SPTorch Studio</div>
          <div className="mt-1 text-xs uppercase tracking-[0.24em] text-cyan-300">AI IDE Platform</div>
        </div>

        <nav className="space-y-1">
          {workspaceSections.map((item) => {
            const Icon = item.icon;
            const active = item.label === "Workspace";
            return (
              <button
                key={item.label}
                type="button"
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

      <div className="flex min-w-0 flex-col gap-4">
        <header className="rounded-lg border border-slate-700/50 bg-[var(--panel)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-100">AI Runtime & Model Evolution Workspace</h1>
              <p className="mt-1 text-sm text-slate-400">Training, observability, versioned tensors, and runtime control in one surface.</p>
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
            <button type="button" className="inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100">
              <Play size={14} />
              Run
            </button>
            <button type="button" className="inline-flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-xs text-slate-200">
              <TerminalSquare size={14} />
              Console
            </button>
            <button type="button" className="inline-flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-xs text-slate-200">
              <Wrench size={14} />
              Doctor
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-4">
            <div className="mb-3 flex items-center gap-2">
              <LayoutDashboard size={18} className="text-cyan-300" />
              <h2 className="text-sm font-semibold text-slate-100">Workspace Home</h2>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
              {lifecycle.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="rounded-md border border-slate-700/50 bg-slate-950/45 p-3">
                    <div className="mb-3 flex items-center justify-between text-slate-400">
                      <Icon size={15} />
                      <span className="text-[10px] uppercase tracking-[0.18em]">{item.label}</span>
                    </div>
                    <div className="truncate text-sm font-medium text-slate-100">{item.value}</div>
                  </div>
                );
              })}
            </div>
          </div>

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
        </section>

        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <VersionedDashboard metrics={metrics} commits={commits} />
          <HardwareFencePanel
            fence={fence}
            hardware={hardware}
            swapping={swapping}
            onSwap={async () => {
              setSwapping(true);
              await triggerAtomicSwap();
            }}
          />
        </section>

        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <MemorySnapshotPanel tensors={status?.tensors ?? []} />
          <AutogradVersionGraph commits={commits} />
        </section>
      </div>
    </main>
  );
}
