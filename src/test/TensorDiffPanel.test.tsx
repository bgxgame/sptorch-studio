import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TensorDiffPanel from "../components/TensorDiffPanel";
import type { TensorDiff } from "../hooks/useTensorDiff";
import type { VersionNode } from "../types";

function commits(): VersionNode[] {
  return [
    { version_id: 1, parent_version: null, committed_at_ms: 1, reason: "bootstrap" },
    { version_id: 2, parent_version: 1, committed_at_ms: 2, reason: "step_2" },
    { version_id: 3, parent_version: 2, committed_at_ms: 3, reason: "step_3" }
  ];
}

function makeTensorDiff(overrides: Partial<TensorDiff> = {}): TensorDiff {
  return {
    diff: null,
    fromVersion: null,
    toVersion: null,
    tensorIdFilter: null,
    loading: false,
    error: null,
    setFromVersion: vi.fn(),
    setToVersion: vi.fn(),
    setTensorIdFilter: vi.fn(),
    run: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
    ...overrides
  };
}

describe("TensorDiffPanel", () => {
  it("renders empty state with instructions when no diff is loaded", () => {
    render(<TensorDiffPanel tensorDiff={makeTensorDiff()} commits={commits()} />);
    expect(screen.getByText(/选择两个 version/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Compare/i })).toBeDisabled();
  });

  it("enables Compare when both versions are set and calls run()", () => {
    const run = vi.fn().mockResolvedValue(undefined);
    render(
      <TensorDiffPanel
        tensorDiff={makeTensorDiff({ fromVersion: 1, toVersion: 3, run })}
        commits={commits()}
      />
    );
    const btn = screen.getByRole("button", { name: /Compare/i });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(run).toHaveBeenCalled();
  });

  it("renders diff entries with changed field badges", () => {
    render(
      <TensorDiffPanel
        tensorDiff={makeTensorDiff({
          fromVersion: 1,
          toVersion: 2,
          diff: {
            from_version: 1,
            to_version: 2,
            entries: [
              {
                tensor_id: "t0",
                before: {
                  tensor_id: "t0",
                  shape: [2, 4],
                  strides: [4, 1],
                  offset: 0,
                  numel: 8,
                  dtype: "F32",
                  device: "CPU",
                  pointers: { active_ptr: "a", shadow_ptr: null, active_version: 1, shadow_version: null }
                },
                after: {
                  tensor_id: "t0",
                  shape: [4, 4],
                  strides: [4, 1],
                  offset: 0,
                  numel: 16,
                  dtype: "F32",
                  device: "CPU",
                  pointers: { active_ptr: "b", shadow_ptr: null, active_version: 2, shadow_version: null }
                },
                changed_fields: ["shape", "numel", "active_ptr"]
              },
              {
                tensor_id: "t1",
                before: null,
                after: null,
                changed_fields: []
              }
            ]
          }
        })}
        commits={commits()}
      />
    );

    expect(screen.getByText("t0")).toBeInTheDocument();
    expect(screen.getByText("3 changed")).toBeInTheDocument();
    expect(screen.getByText("shape")).toBeInTheDocument();
    expect(screen.getByText("[2,4]")).toBeInTheDocument();
    expect(screen.getByText("[4,4]")).toBeInTheDocument();
    expect(screen.getByText("t1")).toBeInTheDocument();
    expect(screen.getByText("unchanged")).toBeInTheDocument();
  });

  it("shows added/removed badges for new or deleted tensors", () => {
    render(
      <TensorDiffPanel
        tensorDiff={makeTensorDiff({
          fromVersion: 1,
          toVersion: 2,
          diff: {
            from_version: 1,
            to_version: 2,
            entries: [
              { tensor_id: "new_t", before: null, after: null, changed_fields: ["__added__"] },
              { tensor_id: "old_t", before: null, after: null, changed_fields: ["__removed__"] }
            ]
          }
        })}
        commits={commits()}
      />
    );
    expect(screen.getByText("added")).toBeInTheDocument();
    expect(screen.getByText("removed")).toBeInTheDocument();
  });

  it("surfaces error from the hook", () => {
    render(
      <TensorDiffPanel
        tensorDiff={makeTensorDiff({ error: "no tensor snapshot for v99" })}
        commits={commits()}
      />
    );
    expect(screen.getByText(/no tensor snapshot/i)).toBeInTheDocument();
  });

  it("shows Clear button when diff is loaded and calls clear()", () => {
    const clear = vi.fn();
    render(
      <TensorDiffPanel
        tensorDiff={makeTensorDiff({
          fromVersion: 1,
          toVersion: 2,
          diff: { from_version: 1, to_version: 2, entries: [] },
          clear
        })}
        commits={commits()}
      />
    );
    const btn = screen.getByRole("button", { name: /Clear/i });
    fireEvent.click(btn);
    expect(clear).toHaveBeenCalled();
  });
});
