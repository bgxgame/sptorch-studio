import { ArrowLeftRight, Diff } from "lucide-react";
import type { TensorDiff } from "../hooks/useTensorDiff";
import type { TensorDiffEntry, VersionNode } from "../types";

interface Props {
  tensorDiff: TensorDiff;
  commits: VersionNode[];
}

export default function TensorDiffPanel({ tensorDiff, commits }: Props) {
  const {
    diff,
    fromVersion,
    toVersion,
    loading,
    error,
    setFromVersion,
    setToVersion,
    run,
    clear
  } = tensorDiff;

  const versions = commits.map((c) => c.version_id).sort((a, b) => b - a);

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-900/50 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Diff size={18} className="text-amber-300" />
        <h2 className="text-sm font-semibold text-slate-100">Tensor Diff</h2>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <VersionPicker label="From" value={fromVersion} versions={versions} onChange={setFromVersion} />
        <ArrowLeftRight size={16} className="mb-1 text-slate-500" />
        <VersionPicker label="To" value={toVersion} versions={versions} onChange={setToVersion} />
        <button
          type="button"
          onClick={run}
          disabled={loading || fromVersion == null || toVersion == null}
          className="rounded-md border border-cyan-400/40 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Comparing..." : "Compare"}
        </button>
        {diff && (
          <button
            type="button"
            onClick={clear}
            className="rounded-md border border-slate-700/60 bg-slate-950/50 px-3 py-1.5 text-xs text-slate-300"
          >
            Clear
          </button>
        )}
      </div>

      {error && (
        <div className="mb-3 rounded-md border border-rose-400/40 bg-rose-500/10 p-2 text-[11px] text-rose-200">
          {error}
        </div>
      )}

      {diff && (
        <div className="space-y-2">
          <div className="text-[11px] text-slate-400">
            v{diff.from_version} → v{diff.to_version} · {diff.entries.length} tensor(s)
          </div>
          {diff.entries.length === 0 && (
            <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs text-slate-500">
              No tensors matched the filter.
            </div>
          )}
          {diff.entries.map((entry) => (
            <DiffEntryRow key={entry.tensor_id} entry={entry} />
          ))}
        </div>
      )}

      {!diff && !error && (
        <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs text-slate-500">
          选择两个 version 然后点 Compare 查看 tensor 布局变化。
        </div>
      )}
    </section>
  );
}

function VersionPicker({
  label,
  value,
  versions,
  onChange
}: {
  label: string;
  value: number | null;
  versions: number[];
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-slate-400">
      {label}
      <select
        value={value ?? ""}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) onChange(v);
        }}
        className="rounded-md border border-slate-700/60 bg-slate-950/80 px-2 py-1.5 text-xs text-slate-200"
      >
        <option value="" disabled>
          pick
        </option>
        {versions.map((v) => (
          <option key={v} value={v}>
            v{v}
          </option>
        ))}
      </select>
    </label>
  );
}

function DiffEntryRow({ entry }: { entry: TensorDiffEntry }) {
  const isAdded = entry.changed_fields.includes("__added__");
  const isRemoved = entry.changed_fields.includes("__removed__");
  const unchanged = entry.changed_fields.length === 0;

  const badge = isAdded
    ? { text: "added", cls: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200" }
    : isRemoved
      ? { text: "removed", cls: "border-rose-400/40 bg-rose-500/10 text-rose-200" }
      : unchanged
        ? { text: "unchanged", cls: "border-slate-600 bg-slate-800/60 text-slate-400" }
        : { text: `${entry.changed_fields.length} changed`, cls: "border-amber-400/40 bg-amber-500/10 text-amber-200" };

  return (
    <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-slate-100">{entry.tensor_id}</span>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.cls}`}>{badge.text}</span>
      </div>

      {!isAdded && !isRemoved && !unchanged && (
        <div className="grid grid-cols-1 gap-1 text-[11px] md:grid-cols-2">
          {entry.changed_fields.map((field) => {
            const before = fieldValue(entry.before, field);
            const after = fieldValue(entry.after, field);
            return (
              <div key={field} className="flex items-center gap-2 rounded-md border border-slate-700/30 bg-slate-900/50 px-2 py-1">
                <span className="w-24 shrink-0 font-mono text-amber-200">{field}</span>
                <span className="truncate text-slate-400">{before}</span>
                <span className="text-slate-600">→</span>
                <span className="truncate text-slate-100">{after}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function fieldValue(snapshot: TensorDiffEntry["before"], field: string): string {
  if (!snapshot) return "—";
  switch (field) {
    case "shape":
      return JSON.stringify(snapshot.shape);
    case "strides":
      return JSON.stringify(snapshot.strides);
    case "offset":
      return String(snapshot.offset);
    case "numel":
      return String(snapshot.numel);
    case "dtype":
      return snapshot.dtype;
    case "device":
      return snapshot.device;
    case "active_ptr":
      return snapshot.pointers.active_ptr;
    case "shadow_ptr":
      return snapshot.pointers.shadow_ptr ?? "null";
    case "active_version":
      return String(snapshot.pointers.active_version);
    case "shadow_version":
      return String(snapshot.pointers.shadow_version ?? "null");
    default:
      return "?";
  }
}
