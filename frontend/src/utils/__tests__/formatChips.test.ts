import { describe, it, expect } from "vitest";
import { formatAmount, formatSignedAmount } from "../formatChips";

describe("formatChips", () => {
  it("formats chips directly in chips mode or when bigBlind is zero", () => {
    expect(formatAmount(10000, 100, "chips")).toBe("10,000");
    expect(formatAmount(250, 0, "bb")).toBe("250");
  });

  it("formats integer and decimal BB amounts", () => {
    expect(formatAmount(10000, 100, "bb")).toBe("100 BB");
    expect(formatAmount(250, 100, "bb")).toBe("2.5 BB");
    expect(formatAmount(0, 100, "bb")).toBe("0 BB");
  });

  it("formats signed values in both modes", () => {
    expect(formatSignedAmount(300, 100, "bb")).toBe("+3 BB");
    expect(formatSignedAmount(-150, 100, "bb")).toBe("-1.5 BB");
    expect(formatSignedAmount(0, 100, "bb")).toBe("0 BB");
    expect(formatSignedAmount(500, 100, "chips")).toBe("+500");
  });
});
