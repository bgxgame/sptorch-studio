import { LayoutDashboard, Zap } from "lucide-react";
import { EngineStatusDto } from "../types";

interface Props {
  headline: string;
  summary: string;
  label: string;
  icon: typeof LayoutDashboard;
  status: EngineStatusDto | null;
  swapping: boolean;
  onSwap: () => Promise<void> | void;
}

export default function TopBar({ headline, summary, label, icon: Icon, status, swapping, onSwap }: Props) {
  const layers = status?.layer_policies.length ?? 0;

  return (
    <header className="rounded-lg border border-slate-700/50 bg-[var(--panel)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-cyan-300">
            <Icon size={14} />
            {label}
          </div>
          <h1 className="text-xl font-semibold text-slate-100">{headline}</h1>
          <p className="mt-1 text-sm text-slate-400">{summary}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-cyan-400/40 bg-cyan-500/10 px-2 py-1 text-cyan-200">
            global v{status?.global_version ?? "-"}
          </span>
          <span className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2 py-1 text-violet-200">
            active v{status?.active_version ?? "-"}
          </span>
          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-1 text-emerald-200">
            layers {layers}
          </span>
          <button
            type="button"
            onClick={onSwap}
            disabled={swapping}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Zap size={14} />
            {swapping ? "Swapping..." : "Swap"}
          </button>
        </div>
      </div>
    </header>
  );
}
