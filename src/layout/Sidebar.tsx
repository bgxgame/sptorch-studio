import { Cable, CircleDot, LayoutDashboard, Radar } from "lucide-react";
import { HardwareState } from "../types";

export type SectionId = "launchpad" | "observatory";

export const sections = [
  {
    id: "launchpad" as const,
    label: "Launchpad",
    headline: "SPTorch Studio 启动台",
    summary: "连接 Runtime,跳转到 Observatory 追踪模型演化与硬件切换。",
    icon: LayoutDashboard
  },
  {
    id: "observatory" as const,
    label: "Observatory",
    headline: "Live Evolution Observatory",
    summary: "一个控制台统一观测 metrics、version、tensor 和硬件 fence。",
    icon: Radar
  }
] satisfies ReadonlyArray<{
  id: SectionId;
  label: string;
  headline: string;
  summary: string;
  icon: typeof LayoutDashboard;
}>;

interface Props {
  activeSection: SectionId;
  onSelect: (id: SectionId) => void;
  hardware: HardwareState | null;
}

export default function Sidebar({ activeSection, onSelect, hardware }: Props) {
  const runtimeOnline = hardware?.online ?? true;

  return (
    <aside className="flex flex-col gap-3 rounded-lg border border-slate-700/50 bg-[var(--panel)] p-3">
      <div className="border-b border-slate-700/50 pb-3">
        <div className="text-lg font-semibold text-slate-100">SPTorch Studio</div>
        <div className="mt-1 text-xs uppercase tracking-[0.24em] text-cyan-300">Live Evolution Observatory</div>
      </div>

      <nav className="space-y-1">
        {sections.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeSection;
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(item.id)}
              className={`flex w-full items-center gap-2 rounded-md border px-2 py-2 text-left text-sm transition ${
                active
                  ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                  : "border-transparent text-slate-300 hover:border-slate-700/60 hover:bg-slate-900/60"
              }`}
            >
              <Icon size={16} />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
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
  );
}
