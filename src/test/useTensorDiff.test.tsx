import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const getTensorDiffMock = vi.fn();

vi.mock("../api", () => ({
  getTensorDiff: (...args: unknown[]) => getTensorDiffMock(...args)
}));

import { useTensorDiff } from "../hooks/useTensorDiff";

describe("useTensorDiff", () => {
  beforeEach(() => {
    getTensorDiffMock.mockResolvedValue({
      from_version: 1,
      to_version: 2,
      entries: [
        {
          tensor_id: "t0",
          before: { tensor_id: "t0", shape: [2, 4], strides: [4, 1], offset: 0, numel: 8, dtype: "F32", device: "CPU", pointers: { active_ptr: "a", shadow_ptr: null, active_version: 1, shadow_version: null } },
          after: { tensor_id: "t0", shape: [4, 4], strides: [4, 1], offset: 0, numel: 16, dtype: "F32", device: "CPU", pointers: { active_ptr: "b", shadow_ptr: null, active_version: 2, shadow_version: null } },
          changed_fields: ["shape", "numel", "active_ptr", "active_version"]
        }
      ]
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("starts with null diff and no error", () => {
    const { result } = renderHook(() => useTensorDiff());
    expect(result.current.diff).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("errors when run() is called without both versions set", async () => {
    const { result } = renderHook(() => useTensorDiff());

    await act(async () => {
      await result.current.run();
    });

    expect(result.current.error).toMatch(/pick both versions/i);
    expect(getTensorDiffMock).not.toHaveBeenCalled();
  });

  it("fetches diff when both versions are set and run() is called", async () => {
    const { result } = renderHook(() => useTensorDiff());

    act(() => {
      result.current.setFromVersion(1);
      result.current.setToVersion(2);
    });

    await act(async () => {
      await result.current.run();
    });

    expect(getTensorDiffMock).toHaveBeenCalledWith(1, 2, null);
    expect(result.current.diff).not.toBeNull();
    expect(result.current.diff?.entries).toHaveLength(1);
    expect(result.current.diff?.entries[0].changed_fields).toContain("shape");
    expect(result.current.error).toBeNull();
  });

  it("passes tensorIdFilter to the API when set", async () => {
    const { result } = renderHook(() => useTensorDiff());

    act(() => {
      result.current.setFromVersion(1);
      result.current.setToVersion(2);
      result.current.setTensorIdFilter("t0");
    });

    await act(async () => {
      await result.current.run();
    });

    expect(getTensorDiffMock).toHaveBeenCalledWith(1, 2, "t0");
  });

  it("surfaces backend errors and clears diff", async () => {
    getTensorDiffMock.mockRejectedValueOnce(new Error("no tensor snapshot for v99"));
    const { result } = renderHook(() => useTensorDiff());

    act(() => {
      result.current.setFromVersion(1);
      result.current.setToVersion(99);
    });

    await act(async () => {
      await result.current.run();
    });

    expect(result.current.error).toBe("no tensor snapshot for v99");
    expect(result.current.diff).toBeNull();
  });

  it("clear() resets diff and error", async () => {
    const { result } = renderHook(() => useTensorDiff());

    act(() => {
      result.current.setFromVersion(1);
      result.current.setToVersion(2);
    });

    await act(async () => {
      await result.current.run();
    });
    expect(result.current.diff).not.toBeNull();

    act(() => {
      result.current.clear();
    });
    expect(result.current.diff).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
