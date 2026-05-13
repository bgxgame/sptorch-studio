import { Cpu, Play, Square, TerminalSquare } from "lucide-react";
import { RuntimeResourceDto, TaskCommandDto, TaskDto, TaskLogDto } from "../types";

interface Props {
  commands: TaskCommandDto[];
  resources: RuntimeResourceDto[];
  tasks: TaskDto[];
  logs: TaskLogDto[];
  selectedTaskId: number | null;
  onRun: (commandId: string) => void;
  onCancel: (taskId: number) => void;
  onSelectTask: (taskId: number) => void;
}

function statusClass(status: string) {
  if (status === "Running" || status === "live") return "border-cyan-400/40 bg-cyan-500/10 text-cyan-100";
  if (status === "Succeeded") return "border-emerald-400/40 bg-emerald-500/10 text-emerald-100";
  if (status === "Failed") return "border-rose-400/40 bg-rose-500/10 text-rose-100";
  if (status === "Canceled") return "border-amber-400/40 bg-amber-500/10 text-amber-100";
  return "border-slate-600 bg-slate-800/60 text-slate-300";
}

export default function DevTasksPanel({
  commands,
  resources,
  tasks,
  logs,
  selectedTaskId,
  onRun,
  onCancel,
  onSelectTask
}: Props) {
  const selectedLogs = selectedTaskId ? logs.filter((log) => log.task_id === selectedTaskId) : logs.slice(-80);

  return (
    <section className="grid grid-cols-1 gap-3">
      <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
        <div className="mb-3 flex items-center gap-2">
          <Cpu size={18} className="text-cyan-300" />
          <h2 className="text-sm font-semibold text-slate-100">Runtime 资源</h2>
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-4">
          {resources.map((resource) => (
            <div key={resource.name} className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-slate-100">{resource.name}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] ${statusClass(resource.status)}`}>
                  {resource.status}
                </span>
              </div>
              <div className="text-xs leading-5 text-slate-400">{resource.detail}</div>
              <div className="mt-2 text-xs text-slate-500">queue depth: {resource.queue_depth}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
          <div className="mb-3 flex items-center gap-2">
            <Play size={18} className="text-emerald-300" />
            <h2 className="text-sm font-semibold text-slate-100">白名单任务</h2>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {commands.map((command) => (
              <button
                key={command.command_id}
                type="button"
                onClick={() => onRun(command.command_id)}
                className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-left transition hover:border-cyan-400/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm text-slate-100">{command.label}</span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">{command.resource}</span>
                </div>
                <div className="mt-1 text-xs text-slate-400">{command.description}</div>
              </button>
            ))}
            {commands.length === 0 && <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs text-slate-500">No commands loaded</div>}
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
          <div className="mb-3 flex items-center gap-2">
            <TerminalSquare size={18} className="text-amber-300" />
            <h2 className="text-sm font-semibold text-slate-100">任务队列</h2>
          </div>
          <div className="max-h-72 space-y-2 overflow-auto">
            {tasks.map((task) => (
              <div
                key={task.task_id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectTask(task.task_id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    onSelectTask(task.task_id);
                  }
                }}
                className={`w-full rounded-md border p-3 text-left transition ${
                  selectedTaskId === task.task_id ? "border-cyan-400/50 bg-cyan-500/10" : "border-slate-700/40 bg-slate-950/50 hover:border-cyan-400/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm text-slate-100">#{task.task_id} {task.label}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${statusClass(task.status)}`}>{task.status}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>{task.resource}</span>
                  {task.status === "Running" && (
                    <button
                      type="button"
                      role="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCancel(task.task_id);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-amber-400/40 px-2 py-0.5 text-amber-200"
                    >
                      <Square size={11} />
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
            {tasks.length === 0 && <div className="rounded-md border border-slate-700/40 bg-slate-950/50 p-3 text-xs text-slate-500">No task history yet</div>}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-700/50 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TerminalSquare size={16} className="text-cyan-300" />
            <h2 className="text-sm font-semibold text-slate-100">实时日志</h2>
          </div>
          <span className="text-xs text-slate-500">{selectedTaskId ? `task #${selectedTaskId}` : "latest stream"}</span>
        </div>
        <div className="max-h-72 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-300">
          {selectedLogs.map((log, idx) => (
            <div key={`${log.task_id}-${log.ts_ms}-${idx}`} className={log.stream === "stderr" ? "text-rose-200" : "text-slate-300"}>
              <span className="text-slate-600">#{log.task_id} {log.stream}&gt; </span>
              {log.line}
            </div>
          ))}
          {selectedLogs.length === 0 && <div className="text-slate-600">No logs yet</div>}
        </div>
      </div>
    </section>
  );
}
