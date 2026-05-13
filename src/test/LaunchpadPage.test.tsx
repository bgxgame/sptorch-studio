import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LaunchpadPage from "../pages/LaunchpadPage";

describe("LaunchpadPage", () => {
  it("routes each template to the expected Observatory tab", () => {
    const onOpenObservatory = vi.fn();
    render(
      <LaunchpadPage
        metrics={[]}
        hardware={null}
        policies={[]}
        onOpenObservatory={onOpenObservatory}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Runtime 热切换/i }));
    fireEvent.click(screen.getByRole("button", { name: /模型演化图谱/i }));
    fireEvent.click(screen.getByRole("button", { name: /Tensor 可观测/i }));

    expect(onOpenObservatory).toHaveBeenNthCalledWith(1, "hardware");
    expect(onOpenObservatory).toHaveBeenNthCalledWith(2, "versions");
    expect(onOpenObservatory).toHaveBeenNthCalledWith(3, "tensors");
  });

  it("renders static launchpad sections (resources, recent, live signals)", () => {
    render(
      <LaunchpadPage
        metrics={[]}
        hardware={{ backend: "test-backend", queue_depth: 0, online: true }}
        policies={[{ layer_name: "embedding", policy: "Single" }]}
        onOpenObservatory={() => undefined}
      />
    );

    expect(screen.getByText("资源与会话")).toBeInTheDocument();
    expect(screen.getByText("最近工作区")).toBeInTheDocument();
    expect(screen.getByText("Live Signals")).toBeInTheDocument();
    expect(screen.getByText("backend: test-backend")).toBeInTheDocument();
    expect(screen.getByText("Single Buffer: 1")).toBeInTheDocument();
  });
});
