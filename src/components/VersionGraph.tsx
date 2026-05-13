import { GitBranch, RotateCcw } from "lucide-react";
import React, { useMemo, useState } from "react";
import ReactFlow, { Controls, MiniMap, Node, Edge } from "reactflow";
import "reactflow/dist/style.css";
import { VersionNode } from "../types";

interface Props {
  commits: VersionNode[];
  activeVersion?: number | null;
  onRollback?: (targetVersion: number) => Promise<void> | void;
  rollbackError?: string | null;
}

export default function VersionGraph({ commits, activeVersion, onRollback, rollbackError }: Props) {
  const [selected, setSelected] = useState<VersionNode | null>(null);
  const [pending, setPending] = useState(false);
  const hasCommits = commits.length > 0;

  const nodes = useMemo<Node[]>(() => {
    const data =
      commits.length > 0 ? commits.slice(-6) : [{ version_id: 1, reason: "bootstrap", committed_at_ms: 0 } as VersionNode];
    return data.map((c, i) => {
      const active = c.version_id === activeVersion;
      return {
        id: String(c.version_id),
        position: { x: i * 180, y: 80 + (i % 2) * 40 },
        data: { label: `commit v${c.version_id}\n${c.reason}` },
        style: {
          background: active ? "rgba(8,145,178,0.35)" : "rgba(17,24,39,0.9)",
          border: active ? "1px solid rgba(103,232,249,0.8)" : "1px solid rgba(148,163,184,0.4)",
          color: "#dbeafe",
          borderRadius: 12,
          width: 150,
          fontSize: 11,
          whiteSpace: "pre-line"
        }
      };
    });
  }, [commits, activeVersion]);

  const edges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    for (let i = 1; i < nodes.length; i++) {
      out.push({ id: `e-${nodes[i - 1].id}-${nodes[i].id}`, source: nodes[i - 1].id, target: nodes[i].id, animated: true });
    }
    return out;
  }, [nodes]);

  const canRollback = selected != null && activeVersion != null && selected.version_id !== activeVersion && !!onRollback;

  const handleRollback = async () => {
    if (!canRollback || !selected || !onRollback) return;
    setPending(true);
    try {
      await onRollback(selected.version_id);
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-900/50 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch size={18} className="text-cyan-300" />
          <h2 className="text-sm font-semibold text-slate-100">Version Graph</h2>
        </div>
        <span className="text-[11px] text-slate-400">active v{activeVersion ?? "-"}</span>
      </div>

      <div className="relative h-64 rounded-xl border border-slate-700/40 bg-slate-950/50">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          onNodeClick={(_, node) => {
            const c = commits.find((x) => String(x.version_id) === node.id);
            if (c) setSelected(c);
          }}
        >
          <MiniMap />
          <Controls />
        </ReactFlow>
        {!hasCommits && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            Waiting for version commits...
          </div>
        )}
      </div>

      {selected && (
        <div className="mt-3 rounded-xl border border-slate-700/40 bg-slate-950/50 p-3 text-xs text-slate-200">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-cyan-200">Version Snapshot v{selected.version_id}</div>
            {onRollback && (
              <button
                type="button"
                onClick={handleRollback}
                disabled={!canRollback || pending}
                className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw size={12} />
                {pending ? "Rolling back..." : `Rollback to v${selected.version_id}`}
              </button>
            )}
          </div>
          <div className="mt-1">reason: {selected.reason}</div>
          <div>parent: {selected.parent_version ?? "none"}</div>
          <div>committed_at_ms: {selected.committed_at_ms}</div>
          {rollbackError && <div className="mt-2 text-rose-300">{rollbackError}</div>}
        </div>
      )}
    </section>
  );
}
