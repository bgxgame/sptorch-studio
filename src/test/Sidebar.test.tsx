import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Sidebar from "../layout/Sidebar";

describe("Sidebar", () => {
  it("marks the active section with aria-pressed=true", () => {
    render(<Sidebar activeSection="observatory" onSelect={() => undefined} hardware={null} />);
    expect(screen.getByRole("button", { name: /^Observatory$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Launchpad$/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onSelect with the clicked section id", () => {
    const onSelect = vi.fn();
    render(<Sidebar activeSection="launchpad" onSelect={onSelect} hardware={null} />);
    fireEvent.click(screen.getByRole("button", { name: /^Observatory$/ }));
    expect(onSelect).toHaveBeenCalledWith("observatory");
  });

  it("shows the runtime as online with backend name when hardware reports online=true", () => {
    render(
      <Sidebar
        activeSection="launchpad"
        onSelect={() => undefined}
        hardware={{ backend: "cuda", queue_depth: 0, online: true }}
      />
    );
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.getByText(/runtime backend: cuda/)).toBeInTheDocument();
  });

  it("shows the runtime as offline when hardware.online=false", () => {
    render(
      <Sidebar
        activeSection="launchpad"
        onSelect={() => undefined}
        hardware={{ backend: "x", queue_depth: 0, online: false }}
      />
    );
    expect(screen.getByText("offline")).toBeInTheDocument();
  });

  it("defaults to online with simulated backend when hardware is null", () => {
    render(<Sidebar activeSection="launchpad" onSelect={() => undefined} hardware={null} />);
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.getByText(/simulated-hal-ffi/)).toBeInTheDocument();
  });
});
