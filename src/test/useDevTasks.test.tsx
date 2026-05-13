import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RuntimeResourceDto, TaskDto, TaskLogDto } from "../types";

const listTaskCommandsMock = vi.fn();
const listTasksMock = vi.fn();
const getTaskLogsMock = vi.fn();
const getRuntimeResourcesMock = vi.fn();
const startTaskMock = vi.fn();
const cancelTaskMock = vi.fn();

let taskUpdatedHandler: ((task: TaskDto) => void) | null = null;
let taskLogHandler: ((log: TaskLogDto) => void) | null = null;
let runtimeResourcesHandler: ((res: RuntimeResourceDto[]) => void) | null = null;

const onTaskUpdatedMock = vi.fn(async (cb: (task: TaskDto) => void) => {
  taskUpdatedHandler = cb;
  return () => undefined;
});
const onTaskLogMock = vi.fn(async (cb: (log: TaskLogDto) => void) => {
  taskLogHandler = cb;
  return () => undefined;
});
const onRuntimeResourcesMock = vi.fn(async (cb: (res: RuntimeResourceDto[]) => void) => {
  runtimeResourcesHandler = cb;
  return () => undefined;
});

vi.mock("../api", () => ({
  listTaskCommands: (...args: unknown[]) => listTaskCommandsMock(...args),
  listTasks: (...args: unknown[]) => listTasksMock(...args),
  getTaskLogs: (...args: unknown[]) => getTaskLogsMock(...args),
  getRuntimeResources: (...args: unknown[]) => getRuntimeResourcesMock(...args),
  startTask: (...args: unknown[]) => startTaskMock(...args),
  cancelTask: (...args: unknown[]) => cancelTaskMock(...args),
  onTaskUpdated: (...args: unknown[]) => onTaskUpdatedMock(...args),
  onTaskLog: (...args: unknown[]) => onTaskLogMock(...args),
  onRuntimeResources: (...args: unknown[]) => onRuntimeResourcesMock(...args)
}));

import { getFallbackRuntimeResources, useDevTasks } from "../hooks/useDevTasks";

function task(id: number, status: TaskDto["status"] = "Queued"): TaskDto {
  return {
    task_id: id,
    command_id: "npm_test",
    label: `task #${id}`,
    resource: "Local CPU Runtime",
    status,
    exit_code: null,
    started_at_ms: null,
    finished_at_ms: null
  };
}

function log(taskId: number, ts: number, line: string): TaskLogDto {
  return { task_id: taskId, ts_ms: ts, stream: "stdout", line };
}

describe("useDevTasks", () => {
  beforeEach(() => {
    taskUpdatedHandler = null;
    taskLogHandler = null;
    runtimeResourcesHandler = null;

    listTaskCommandsMock.mockResolvedValue([
      { command_id: "npm_test", label: "npm run test", description: "frontend tests", resource: "Local CPU Runtime" }
    ]);
    listTasksMock.mockResolvedValue([]);
    getTaskLogsMock.mockResolvedValue([]);
    getRuntimeResourcesMock.mockResolvedValue([
      { name: "Local CPU Runtime", status: "idle", detail: "local", queue_depth: 0, online: true }
    ]);
    startTaskMock.mockImplementation(async (commandId: string) => {
      void commandId;
      return task(1, "Queued");
    });
    cancelTaskMock.mockImplementation(async (id: number) => task(id, "Canceled"));
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("bootstraps commands, tasks, and resources", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => {
      expect(result.current.commands).toHaveLength(1);
      expect(result.current.resources).toHaveLength(1);
    });
    expect(result.current.tasks).toEqual([]);
    expect(result.current.selectedTaskId).toBeNull();
  });

  it("runTask seeds the queue and stickies selectedTaskId", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(result.current.commands).toHaveLength(1));

    await act(async () => {
      await result.current.runTask("npm_test");
    });

    expect(startTaskMock).toHaveBeenCalledWith("npm_test");
    expect(result.current.tasks).toHaveLength(1);
    expect(result.current.selectedTaskId).toBe(1);
  });

  it("sorts tasks descending on every onTaskUpdated event", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(taskUpdatedHandler).toBeTruthy());

    act(() => {
      taskUpdatedHandler?.(task(2, "Running"));
      taskUpdatedHandler?.(task(5, "Queued"));
      taskUpdatedHandler?.(task(3, "Queued"));
    });

    await waitFor(() => {
      expect(result.current.tasks.map((t) => t.task_id)).toEqual([5, 3, 2]);
    });
  });

  it("replaces an existing task instead of duplicating it", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(taskUpdatedHandler).toBeTruthy());

    act(() => {
      taskUpdatedHandler?.(task(7, "Queued"));
      taskUpdatedHandler?.(task(7, "Running"));
    });

    await waitFor(() => {
      expect(result.current.tasks).toHaveLength(1);
      expect(result.current.tasks[0].status).toBe("Running");
    });
  });

  it("stickies selectedTaskId on the first observed task only", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(taskUpdatedHandler).toBeTruthy());

    act(() => {
      taskUpdatedHandler?.(task(11, "Queued"));
      taskUpdatedHandler?.(task(12, "Queued"));
    });

    await waitFor(() => expect(result.current.selectedTaskId).toBe(11));
  });

  it("caps the log buffer at 500 entries", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(taskLogHandler).toBeTruthy());

    act(() => {
      for (let i = 0; i < 600; i++) {
        taskLogHandler?.(log(1, i, `line ${i}`));
      }
    });

    await waitFor(() => {
      expect(result.current.logs).toHaveLength(500);
      expect(result.current.logs[0].line).toBe("line 100");
      expect(result.current.logs.at(-1)?.line).toBe("line 599");
    });
  });

  it("select() merges backend logs and replaces the task's prior entries", async () => {
    getTaskLogsMock.mockResolvedValueOnce([log(9, 1, "from-backend-1"), log(9, 2, "from-backend-2")]);

    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(taskLogHandler).toBeTruthy());

    act(() => {
      taskLogHandler?.(log(9, 0, "stale-streamed"));
      taskLogHandler?.(log(8, 0, "other-task"));
    });

    await act(async () => {
      await result.current.select(9);
    });

    expect(result.current.selectedTaskId).toBe(9);
    const t9 = result.current.logs.filter((l) => l.task_id === 9);
    expect(t9.map((l) => l.line)).toEqual(["from-backend-1", "from-backend-2"]);
    const t8 = result.current.logs.filter((l) => l.task_id === 8);
    expect(t8).toHaveLength(1);
  });

  it("mirrors runtime resources from the event channel", async () => {
    const { result } = renderHook(() => useDevTasks());
    await waitFor(() => expect(runtimeResourcesHandler).toBeTruthy());

    act(() => {
      runtimeResourcesHandler?.([
        { name: "Local CPU Runtime", status: "live", detail: "running", queue_depth: 1, online: true }
      ]);
    });

    await waitFor(() => {
      expect(result.current.resources[0].status).toBe("live");
      expect(result.current.resources[0].queue_depth).toBe(1);
    });
  });
});

describe("getFallbackRuntimeResources", () => {
  it("returns the two local runtimes used when the backend reports nothing", () => {
    const fallback = getFallbackRuntimeResources();
    expect(fallback.map((r) => r.name)).toEqual(["Local CPU Runtime", "SPTorch HAL Backend"]);
    expect(fallback.every((r) => r.online)).toBe(true);
  });
});
