import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TasksDrawer from "../layout/TasksDrawer";
import type { DevTasks } from "../hooks/useDevTasks";
import type { TaskDto } from "../types";

vi.mock("../components/DevTasksPanel", () => ({
  default: ({
    commands,
    resources,
    tasks,
    logs,
    selectedTaskId,
    onRun,
    onCancel,
    onSelectTask
  }: {
    commands: Array<{ command_id: string }>;
    resources: Array<{ name: string }>;
    tasks: TaskDto[];
    logs: Array<{ line: string }>;
    selectedTaskId: number | null;
    onRun: (id: string) => void;
    onCancel: (id: number) => void;
    onSelectTask: (id: number) => void;
  }) => (
    <div data-testid="dev-tasks-panel">
      <div>commands:{commands.length}</div>
      <div>resources:{resources.length}</div>
      <div>tasks:{tasks.length}</div>
      <div>logs:{logs.length}</div>
      <div>selected:{selectedTaskId ?? "none"}</div>
      <button type="button" onClick={() => onRun("npm_test")}>panel-run</button>
      <button type="button" onClick={() => onCancel(9)}>panel-cancel</button>
      <button type="button" onClick={() => onSelectTask(7)}>panel-select</button>
    </div>
  )
}));

function task(id: number, status: TaskDto["status"]): TaskDto {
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

function makeDevTasks(overrides: Partial<DevTasks> = {}): DevTasks {
  return {
    commands: [{ command_id: "npm_test", label: "npm test", description: "d", resource: "Local CPU Runtime" }],
    tasks: [task(1, "Running"), task(2, "Running"), task(3, "Queued")],
    logs: [],
    resources: [],
    selectedTaskId: null,
    runTask: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
    select: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

describe("TasksDrawer", () => {
  it("is collapsed when open=false and exposes only the toggle", () => {
    render(<TasksDrawer open={false} onToggle={() => undefined} devTasks={makeDevTasks()} />);
    expect(screen.queryByTestId("dev-tasks-panel")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Dev Tasks/i })).toHaveAttribute("aria-expanded", "false");
  });

  it("renders the panel and summary badge when open=true", () => {
    render(<TasksDrawer open={true} onToggle={() => undefined} devTasks={makeDevTasks()} />);
    expect(screen.getByTestId("dev-tasks-panel")).toBeInTheDocument();
    expect(screen.getByText(/running 2 · total 3/)).toBeInTheDocument();
  });

  it("fires onToggle when the header is clicked", () => {
    const onToggle = vi.fn();
    render(<TasksDrawer open={false} onToggle={onToggle} devTasks={makeDevTasks()} />);
    fireEvent.click(screen.getByRole("button", { name: /Dev Tasks/i }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("passes resources through and falls back to the local pair when empty", () => {
    const { rerender } = render(
      <TasksDrawer
        open={true}
        onToggle={() => undefined}
        devTasks={makeDevTasks({
          resources: [
            { name: "Remote Runtime Agent", status: "live", detail: "", queue_depth: 0, online: true }
          ]
        })}
      />
    );
    expect(screen.getByTestId("dev-tasks-panel")).toHaveTextContent("resources:1");

    rerender(
      <TasksDrawer
        open={true}
        onToggle={() => undefined}
        devTasks={makeDevTasks({ resources: [] })}
      />
    );
    expect(screen.getByTestId("dev-tasks-panel")).toHaveTextContent("resources:2");
  });

  it("wires onRun/onCancel/onSelectTask to the devTasks hook", () => {
    const devTasks = makeDevTasks();
    render(<TasksDrawer open={true} onToggle={() => undefined} devTasks={devTasks} />);

    fireEvent.click(screen.getByRole("button", { name: "panel-run" }));
    fireEvent.click(screen.getByRole("button", { name: "panel-cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "panel-select" }));

    expect(devTasks.runTask).toHaveBeenCalledWith("npm_test");
    expect(devTasks.cancel).toHaveBeenCalledWith(9);
    expect(devTasks.select).toHaveBeenCalledWith(7);
  });
});
