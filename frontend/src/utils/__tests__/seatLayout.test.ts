import { describe, it, expect } from "vitest";
import { clampMaxPlayers, getVisualSeatIndex } from "../seatLayout";

describe("seatLayout", () => {
  it("clamps invalid values to 8", () => {
    expect(clampMaxPlayers(undefined)).toBe(8);
    expect(clampMaxPlayers(1)).toBe(8);
    expect(clampMaxPlayers(12)).toBe(8);
    expect(clampMaxPlayers(2)).toBe(2);
    expect(clampMaxPlayers(6)).toBe(6);
  });

  it("places 2 seats symmetrically top and bottom and rotates hero to bottom", () => {
    expect(getVisualSeatIndex(0, 0, 2, false)).toBe(0);
    expect(getVisualSeatIndex(1, 0, 2, false)).toBe(4);
    expect(getVisualSeatIndex(1, 1, 2, true)).toBe(0);
    expect(getVisualSeatIndex(0, 1, 2, true)).toBe(4);
  });

  it("maps 4 and 6 seats cleanly without collisions", () => {
    const four = [0, 1, 2, 3].map((s) => getVisualSeatIndex(s, 0, 4, false));
    expect(four).toEqual([0, 2, 4, 6]);

    const six = [0, 1, 2, 3, 4, 5].map((s) => getVisualSeatIndex(s, 2, 6, true));
    expect(new Set(six).size).toBe(6);
    expect(six[2]).toBe(0);
  });
});
