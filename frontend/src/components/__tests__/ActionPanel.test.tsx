import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import ActionPanel from "../ActionPanel";
import type { GameStateResponse } from "../../types";

afterEach(cleanup);

function makeState(overrides: Partial<GameStateResponse> = {}, heroOverrides = {}): GameStateResponse {
  return {
    players: [
      {
        id: "hero",
        name: "Hero",
        chips: 1000,
        bet: 100,
        folded: false,
        all_in: false,
        acted: false,
        sitting_out: false,
        seat: 0,
        hands_played: 1,
        hands_vpip: 1,
        biggest_pot_won: 0,
        ...heroOverrides,
      },
      {
        id: "villain",
        name: "Villain",
        chips: 0,
        bet: 150,
        folded: false,
        all_in: true,
        acted: true,
        sitting_out: false,
        seat: 1,
        hands_played: 1,
        hands_vpip: 1,
        biggest_pot_won: 0,
      },
    ],
    board: ["2♣", "7♦", "J♥"],
    phase: "Flop",
    pot: 250,
    current_bet: 150,
    active_idx: 0,
    active_player_id: "hero",
    dealer_idx: 0,
    small_blind: 10,
    big_blind: 20,
    last_raise_size: 100,
    min_raise: 250,
    action_deadline: 0,
    hand_count: 1,
    observer_count: 0,
    blinds_raise_deadline: 0,
    starting_chips: 0,
    ...overrides,
  };
}

describe("ActionPanel", () => {
  it("allows raise and hotkeys when hero has not acted", () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(<ActionPanel gameState={makeState()} playerId="hero" onAction={onAction} />);

    expect(screen.getByRole("button", { name: /Raise/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Call/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "r" });
    expect(onAction).toHaveBeenCalledWith("raise", 250);
  });

  it("locks raise and raising all-in after incomplete all-in when hero already acted", () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(
      <ActionPanel
        gameState={makeState({}, { acted: true, chips: 1000 })}
        playerId="hero"
        onAction={onAction}
      />
    );

    expect(screen.queryByRole("button", { name: /^Raise/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /All-In/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Re-raise locked/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Fold/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Call/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "a" });
    expect(onAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Call/i }));
    expect(onAction).toHaveBeenCalledWith("call", undefined);
  });

  it("allows calling all-in when hero stack is at or below toCall even if acted", () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(
      <ActionPanel
        gameState={makeState({}, { acted: true, chips: 40 })}
        playerId="hero"
        onAction={onAction}
      />
    );

    expect(screen.getByRole("button", { name: /All-In/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "a" });
    expect(onAction).toHaveBeenCalledWith("all_in", undefined);
  });

  it("executes Check / Fold pre-action when hero turn arrives", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ActionPanel
        gameState={makeState({ active_player_id: "villain", current_bet: 100 })}
        playerId="hero"
        onAction={onAction}
      />
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Check \/ Fold/i }));
    rerender(
      <ActionPanel
        gameState={makeState({ active_player_id: "hero", current_bet: 100 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("check", undefined));

    onAction.mockClear();
    rerender(
      <ActionPanel
        gameState={makeState({ hand_count: 2, active_player_id: "villain", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Check \/ Fold/i }));
    rerender(
      <ActionPanel
        gameState={makeState({ hand_count: 2, active_player_id: "hero", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("fold", undefined));
  });

  it("Auto-Check checks when free and cancels when facing a bet", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ActionPanel
        gameState={makeState({ active_player_id: "villain", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Auto-Check/i }));
    rerender(
      <ActionPanel
        gameState={makeState({ active_player_id: "hero", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(onAction).not.toHaveBeenCalled();

    rerender(
      <ActionPanel
        gameState={makeState({ hand_count: 3, active_player_id: "villain", current_bet: 100 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Auto-Check/i }));
    rerender(
      <ActionPanel
        gameState={makeState({ hand_count: 3, active_player_id: "hero", current_bet: 100 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("check", undefined));
  });

  it("executes Call Any pre-action when facing a bet", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ActionPanel
        gameState={makeState({ active_player_id: "villain", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Call Any/i }));
    rerender(
      <ActionPanel
        gameState={makeState({ active_player_id: "hero", current_bet: 150 })}
        playerId="hero"
        onAction={onAction}
      />
    );
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("call", undefined));
  });

  it("renders Run It Twice vote buttons when pending and eligible", () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    const onVote = vi.fn();
    render(
      <ActionPanel
        gameState={makeState({
          run_it_twice_pending: true,
          run_it_twice_eligible: ["hero", "villain"],
          run_it_twice_votes: {},
        })}
        playerId="hero"
        onAction={onAction}
        onRunItTwiceVote={onVote}
      />
    );

    expect(screen.getByText(/Run It Twice\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Run Twice/i }));
    expect(onVote).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: /Run Once/i }));
    expect(onVote).toHaveBeenCalledWith(false);
  });

  it("formats Call and Raise amounts in BB when displayUnit is bb", () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(
      <ActionPanel
        gameState={makeState({
          big_blind: 100,
          current_bet: 250,
          last_raise_size: 150,
          min_raise: 400,
        }, { bet: 100, chips: 1000 })}
        playerId="hero"
        onAction={onAction}
        displayUnit="bb"
      />
    );

    expect(screen.getByRole("button", { name: /Call.*1\.5 BB/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Raise.*4 BB/i })).toBeInTheDocument();
  });
});
