import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import StartingHandsMatrix from "../StartingHandsMatrix";
import { StartingHandStats } from "../../types";

const sampleHands: StartingHandStats[] = [
  {
    hand: "AA",
    hands_played: 4,
    hands_won: 3,
    win_rate_pct: 75,
    vpip_pct: 100,
    net_chips: 600,
    net_bb: 30,
    bb_per_100: 750,
  },
  {
    hand: "AKs",
    hands_played: 2,
    hands_won: 1,
    win_rate_pct: 50,
    vpip_pct: 100,
    net_chips: -100,
    net_bb: -5,
    bb_per_100: -250,
  },
];

describe("StartingHandsMatrix", () => {
  it("renders all 169 starting hand cells and displays stats on click", () => {
    render(<StartingHandsMatrix hands={sampleHands} />);

    const cells = screen.getAllByTestId(/^hand-cell-/);
    expect(cells).toHaveLength(169);

    const aaCell = screen.getByTestId("hand-cell-AA");
    const aksCell = screen.getByTestId("hand-cell-AKs");
    expect(aaCell).toHaveTextContent("+750");
    expect(aksCell).toHaveTextContent("-250");

    fireEvent.click(aaCell);
    expect(screen.getByText("3/4 won")).toBeInTheDocument();
    expect(screen.getByText("+30")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Win %" }));
    expect(aaCell).toHaveTextContent("75%");
    expect(aksCell).toHaveTextContent("50%");

    fireEvent.click(screen.getByRole("button", { name: "Hands" }));
    expect(aaCell).toHaveTextContent("4");
    expect(aksCell).toHaveTextContent("2");
  });
});
