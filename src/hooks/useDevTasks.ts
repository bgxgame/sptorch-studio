import { useEffect, useState } from "react";
import {
  cancelTask,
  getRuntimeResources,
  getTaskLogs,
  listTaskCommands,
  listTasks,
  onRuntimeResources,
  onTaskLog,
  onTaskUpdated,
  startTask
} from "../api";
import { RuntimeResourceDto, TaskCommandDto, TaskDto, TaskLogDto } from "../types";

export interface DevTasks {
  commands: TaskCommandDto[];
  tasks: TaskDto[];
  logs: TaskLogDto[];
  resources: RuntimeResourceDto[];
  selectedTaskId: number | null;
  runTask: (commandId: string) => Promise<void>;
  cancel: (taskId: number) => Promise<void>;
  select: (taskId: number) => Promise<void>;
}

export function useDevTasks(): DevTasks {
  const [commands, setCommands] = useState<TaskCommandDto[]>([]);
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [logs, setLogs] = useState<TaskLogDto[]>([]);
  const [resources, setResources] = useState<RuntimeResourceDto[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);

  useEffect(() => {
    let unlistenTaskUpdated: (() => void) | undefined;
    let unlistenTaskLog: (() => void) | undefined;
    let unlistenRuntimeResources: (() => void) | undefined;

    (async () => {
      const [cmds, existing, res] = await Promise.all([
        listTaskCommands(),
        listTasks(),
        getRuntimeResources()
      ]);
      setCommands(cmds);
      setTasks(existing);
      setResources(res);

      unlistenTaskUpdated = await onTaskUpdated((task) => {
        setTasks((prev) => {
          const without = prev.filter((item) => item.task_id !== task.task_id);
          return [task, ...without].sort((a, b) => b.task_id - a.task_id);
        });
        setSelectedTaskId((prev) => prev ?? task.task_id);
      });

      unlistenTaskLog = await onTaskLog((log) => {
        setLogs((prev) => [...prev.slice(-499), log]);
      });

      unlistenRuntimeResources = await onRuntimeResources((next) => {
        setResources(next);
      });
    })();

    return () => {
      unlistenTaskUpdated?.();
      unlistenTaskLog?.();
      unlistenRuntimeResources?.();
    };
  }, []);

  const runTask = async (commandId: string) => {
    const task = await startTask(commandId);
    setSelectedTaskId(task.task_id);
    setTasks((prev) => [task, ...prev.filter((item) => item.task_id !== task.task_id)]);
  };

  const cancel = async (taskId: number) => {
    const task = await cancelTask(taskId);
    setTasks((prev) =>
      [task, ...prev.filter((item) => item.task_id !== task.task_id)].sort((a, b) => b.task_id - a.task_id)
    );
  };

  const select = async (taskId: number) => {
    setSelectedTaskId(taskId);
    const taskLogs = await getTaskLogs(taskId);
    setLogs((prev) => {
      const withoutTask = prev.filter((log) => log.task_id !== taskId);
      return [...withoutTask, ...taskLogs].slice(-500);
    });
  };

  return { commands, tasks, logs, resources, selectedTaskId, runTask, cancel, select };
}

export function getFallbackRuntimeResources(): RuntimeResourceDto[] {
  return [
    {
      name: "Local CPU Runtime",
      status: "idle",
      detail: "本地白名单任务运行通道",
      queue_depth: 0,
      online: true
    },
    {
      name: "SPTorch HAL Backend",
      status: "idle",
      detail: "HAL probe / environment inspection",
      queue_depth: 0,
      online: true
    }
  ];
}
