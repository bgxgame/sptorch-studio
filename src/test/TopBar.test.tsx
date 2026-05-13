import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LayoutDashboard } from "lucide-react";
import TopBar from "../layout/TopBar";
import type { EngineStatusDto } from "../types";

function makeStatus(): EngineStatusDto {
  return {
    global_version: 7,
    active_version: 5,
    chain_head: null,
    layer_policies: [
      { layer_name: "a", policy: "Single" },
      { layer_name: "b", policy: "Double" },
      { layer_name: "c", policy: "Single" }
    ],
    tensors: []
  };
}

describe("TopBar", () => {
  it("renders headline, label, and version/layers badges from status", () => {
    render(
      <TopBar
        headline="Live Evolution Observatory"
        summary="一个控制台"
        label="Observatory"
        icon={LayoutDashboard}
        status={makeStatus()}
        swapping={false}
        onSwap={() => undefined}
      />
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Live Evolution Observatory");
    expect(screen.getByText("Observatory")).toBeInTheDocument();
    expect(screen.getByText("global v7")).toBeInTheDocument();
    expect(screen.getByText("active v5")).toBeInTheDocument();
    expect(screen.getByText("layers 3")).toBeInTheDocument();
  });

  it("shows dashes and zero layers when status is null", () => {
    render(
      <TopBar
        headline="x"
        summary="y"
        label="Launchpad"
        icon={LayoutDashboard}
        status={null}
        swapping={false}
        onSwap={() => undefined}
      />
    );

    expect(screen.getByText("global v-")).toBeInTheDocument();
    expect(screen.getByText("active v-")).toBeInTheDocument();
    expect(screen.getByText("layers 0")).toBeInTheDocument();
  });

  it("calls onSwap when Swap is clicked and disables while swapping", () => {
    const onSwap = vi.fn();
    const { rerender } = render(
      <TopBar
        headline="x"
        summary="y"
        label="Observatory"
        icon={LayoutDashboard}
        status={makeStatus()}
        swapping={false}
        onSwap={onSwap}
      />
    );

    const btn = screen.getByRole("button", { name: /^Swap$/ });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onSwap).toHaveBeenCalledTimes(1);

    rerender(
      <TopBar
        headline="x"
        summary="y"
        label="Observatory"
        icon={LayoutDashboard}
        status={makeStatus()}
        swapping={true}
        onSwap={onSwap}
      />
    );

    expect(screen.getByRole("button", { name: /Swapping\.\.\./i })).toBeDisabled();
  });
});
