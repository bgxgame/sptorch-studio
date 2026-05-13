import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import VersionGraph from "../components/VersionGraph";
import type { VersionNode } from "../types";

vi.mock("reactflow", () => {
  const React = require("react");
  interface ReactFlowStubProps {
    nodes: Array<{ id: string }>;
    children?: React.ReactNode;
    onNodeClick?: (event: unknown, node: { id: string }) => void;
  }
  const ReactFlow = ({ nodes, children, onNodeClick }: ReactFlowStubProps) =>
    React.createElement(
      "div",
      { "data-testid": "react-flow" },
      nodes.map((n) =>
        React.createElement(
          "button",
          {
            key: n.id,
            "data-testid": `rf-node-${n.id}`,
            onClick: () => onNodeClick?.({}, n)
          },
          `node-${n.id}`
        )
      ),
      children
    );
  return {
    default: ReactFlow,
    Controls: () => null,
    MiniMap: () => null
  };
});

function commits(): VersionNode[] {
  return [
    { version_id: 1, parent_version: null, committed_at_ms: 1, reason: "bootstrap" },
    { version_id: 2, parent_version: 1, committed_at_ms: 2, reason: "step_2" },
    { version_id: 3, parent_version: 2, committed_at_ms: 3, reason: "step_3" }
  ];
}

describe("VersionGraph rollback", () => {
  it("shows rollback button for non-active commit and triggers onRollback", async () => {
    const onRollback = vi.fn().mockResolvedValue(undefined);
    render(<VersionGraph commits={commits()} activeVersion={3} onRollback={onRollback} />);

    fireEvent.click(screen.getByTestId("rf-node-2"));

    const btn = screen.getByRole("button", { name: /Rollback to v2/i });
    expect(btn).toBeEnabled();

    await act(async () => {
      fireEvent.click(btn);
    });
    expect(onRollback).toHaveBeenCalledWith(2);
  });

  it("disables rollback for the currently active commit", () => {
    const onRollback = vi.fn();
    render(<VersionGraph commits={commits()} activeVersion={3} onRollback={onRollback} />);

    fireEvent.click(screen.getByTestId("rf-node-3"));

    const btn = screen.getByRole("button", { name: /Rollback to v3/i });
    expect(btn).toBeDisabled();
  });

  it("renders a rollback error when provided", () => {
    render(
      <VersionGraph
        commits={commits()}
        activeVersion={3}
        onRollback={() => undefined}
        rollbackError="version 2 not in chain"
      />
    );

    fireEvent.click(screen.getByTestId("rf-node-2"));
    expect(screen.getByText(/not in chain/i)).toBeInTheDocument();
  });

  it("hides rollback button entirely when onRollback is omitted", () => {
    render(<VersionGraph commits={commits()} activeVersion={3} />);
    fireEvent.click(screen.getByTestId("rf-node-2"));
    expect(screen.queryByRole("button", { name: /Rollback/i })).not.toBeInTheDocument();
  });
});
