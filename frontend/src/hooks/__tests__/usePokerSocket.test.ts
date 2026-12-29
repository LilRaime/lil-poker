import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePokerSocket } from "../usePokerSocket";
import { pokerApi } from "../../services/api";

vi.mock("../../services/api", () => ({
  pokerApi: {
    listRooms: vi.fn().mockResolvedValue([]),
  },
}));

class MockWebSocket {
  static OPEN = 1;
  static instances: MockWebSocket[] = [];
  readyState = MockWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  close = vi.fn((code?: number) => {
    this.onclose?.({ code: code ?? 1000 });
  });
  url: string;
  send = vi.fn();

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
}

describe("usePokerSocket", () => {
  const originalWS = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.clearAllMocks();
    vi.stubGlobal("WebSocket", MockWebSocket);
  });

  afterEach(() => {
    vi.stubGlobal("WebSocket", originalWS);
  });

  it("handles Collision phase by setting collision error and stopping reconnect", () => {
    const { result } = renderHook(() => usePokerSocket("u1", "ROOM01"));
    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.onmessage?.({ data: JSON.stringify({ phase: "Collision" }) });
    });

    expect(result.current.errorMessage).toBe("collision");
    expect(ws.close).toHaveBeenCalledWith(1000);
    expect(pokerApi.listRooms).not.toHaveBeenCalled();
  });

  it("handles Closed phase by preserving closed state and stopping reconnect", () => {
    const { result } = renderHook(() => usePokerSocket("u1", "ROOM01"));
    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.onmessage?.({ data: JSON.stringify({ phase: "Closed" }) });
    });

    expect(result.current.gameState?.phase).toBe("Closed");
    expect(result.current.gameState?.players).toEqual([]);
    expect(result.current.gameState?.board).toEqual([]);
    expect(ws.close).toHaveBeenCalledWith(1000);
    expect(pokerApi.listRooms).not.toHaveBeenCalled();
  });
});
