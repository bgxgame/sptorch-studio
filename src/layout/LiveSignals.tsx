import { Activity, Layers3 } from "lucide-react";
import { EvolutionMetrics, HardwareState, LayerPolicy } from "../types";

interface Props {
  metrics: EvolutionMetrics[];
  hardware: HardwareState | null;
  policies: LayerPolicy[];
}

export default function LiveSignals({ metrics, hardware, policies }: Props) {
  const single = policies.filter((p) => p.policy === "Single").length;
  const double = policies.filter((p) => p.policy === "Double").length;
  const latest = metrics.at(-1);
  const runtimeOnline = hardware?.online ?? true;

  return (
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
          <div>Single Buffer: {single}</div>
          <div>Double Buffer: {double}</div>
        </div>
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2 text-slate-300">
          <div className="mb-1 flex items-center gap-1 text-slate-400">
            <Activity size={13} /> Metrics Stream
          </div>
          <div>samples: {metrics.length}</div>
          <div>latest loss: {latest?.loss?.toFixed(4) ?? "-"}</div>
        </div>
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-2 text-slate-300">
          <div className="mb-1 text-slate-400">Hardware</div>
          <div>backend: {hardware?.backend ?? "simulated-hal-ffi"}</div>
          <div>online: {String(runtimeOnline)}</div>
        </div>
      </div>
    </div>
  );
}
