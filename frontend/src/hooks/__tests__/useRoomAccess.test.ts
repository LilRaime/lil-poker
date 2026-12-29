import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useRoomAccess } from "../useRoomAccess";
import { pokerApi } from "../../services/api";

vi.mock("../../services/api", () => ({
  pokerApi: {
    getRoomAccess: vi.fn(),
    unlockRoom: vi.fn(),
  },
}));

describe("useRoomAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns granted for a public room", async () => {
    vi.mocked(pokerApi.getRoomAccess).mockResolvedValue({
      name: "Open Table",
      has_password: false,
      unlocked: true,
    });

    const { result } = renderHook(() => useRoomAccess("u1", "ROOM01"));
    await waitFor(() => expect(result.current.status).toBe("granted"));
    expect(result.current.roomName).toBe("Open Table");
  });

  it("returns locked for a protected room and grants access after unlock", async () => {
    vi.mocked(pokerApi.getRoomAccess).mockResolvedValue({
      name: "VIP Table",
      has_password: true,
      unlocked: false,
    });
    vi.mocked(pokerApi.unlockRoom).mockResolvedValue(undefined);

    const { result } = renderHook(() => useRoomAccess("u1", "PRIV01"));
    await waitFor(() => expect(result.current.status).toBe("locked"));
    expect(result.current.roomName).toBe("VIP Table");

    await act(async () => {
      await result.current.unlock("secret");
    });
    expect(pokerApi.unlockRoom).toHaveBeenCalledWith("PRIV01", "secret");
    expect(result.current.status).toBe("granted");
  });

  it("falls back to granted when access request fails", async () => {
    vi.mocked(pokerApi.getRoomAccess).mockRejectedValue(new Error("network"));

    const { result } = renderHook(() => useRoomAccess("u1", "MISS01"));
    await waitFor(() => expect(result.current.status).toBe("granted"));
  });

  it("returns not_found when access request returns 404", async () => {
    const err = Object.assign(new Error("room not found"), { status: 404 });
    vi.mocked(pokerApi.getRoomAccess).mockRejectedValue(err);

    const { result } = renderHook(() => useRoomAccess("u1", "GONE01"));
    await waitFor(() => expect(result.current.status).toBe("not_found"));
  });
});
