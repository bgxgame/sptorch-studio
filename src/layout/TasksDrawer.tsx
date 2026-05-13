import { ChevronDown, ChevronUp, TerminalSquare } from "lucide-react";
import DevTasksPanel from "../components/DevTasksPanel";
import { DevTasks, getFallbackRuntimeResources } from "../hooks/useDevTasks";

interface Props {
  open: boolean;
  onToggle: () => void;
  devTasks: DevTasks;
}

export default function TasksDrawer({ open, onToggle, devTasks }: Props) {
  const { commands, tasks, logs, resources, selectedTaskId, runTask, cancel, select } = devTasks;
  const runningTasks = tasks.filter((t) => t.status === "Running").length;
  const resourcesForPanel = resources.length > 0 ? resources : getFallbackRuntimeResources();

  return (
    <section className="rounded-lg border border-slate-700/50 bg-[var(--panel)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-900/60"
      >
        <TerminalSquare size={14} className="text-cyan-300" />
        <span className="font-semibold">Dev Tasks</span>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
          running {runningTasks} · total {tasks.length}
        </span>
        <span className="ml-auto inline-flex items-center">
          {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-3">
          <DevTasksPanel
            commands={commands}
            resources={resourcesForPanel}
            tasks={tasks}
            logs={logs}
            selectedTaskId={selectedTaskId}
            onRun={runTask}
            onCancel={cancel}
            onSelectTask={select}
          />
        </div>
      )}
    </section>
  );
}
