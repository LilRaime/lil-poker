import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { GameStateResponse } from "../types";
import { DisplayUnit, formatAmount } from "../utils/formatChips";

type PreActionMode = "check_fold" | "auto_check" | "call_any";

const PRE_ACTION_OPTIONS: Array<{ id: PreActionMode; label: string }> = [
  { id: "check_fold", label: "Check / Fold" },
  { id: "auto_check", label: "Auto-Check" },
  { id: "call_any", label: "Call Any" },
];

interface ActionPanelProps {
  gameState: GameStateResponse;
  playerId: string;
  onAction: (action: string, amount?: number) => void;
  showCards?: boolean;
  onShowCardsToggle?: (show: boolean) => void;
  onRunItTwiceVote?: (agree: boolean) => void;
  displayUnit?: DisplayUnit;
}

export default function ActionPanel({
  gameState,
  playerId,
  onAction,
  showCards,
  onShowCardsToggle,
  onRunItTwiceVote,
  displayUnit = "chips",
}: ActionPanelProps) {
  const hero = gameState.players.find((p) => p.id === playerId);
  const isHeroActive =
    gameState.active_player_id
      ? gameState.active_player_id === playerId
      : gameState.players[gameState.active_idx]?.id === playerId;

  const currentBet = gameState.current_bet;
  const heroBet = hero?.bet || 0;
  const toCall = Math.max(0, currentBet - heroBet);
  const heroChips = hero?.chips || 0;
  const effectiveCall = Math.min(toCall, heroChips);

  const lastRaiseSize =
    gameState.last_raise_size && gameState.last_raise_size > 0
      ? gameState.last_raise_size
      : gameState.big_blind;
  const minRaise =
    gameState.min_raise && gameState.min_raise > 0
      ? gameState.min_raise
      : currentBet + lastRaiseSize;
  const maxRaise = heroChips + heroBet;

  const clampRaise = useCallback(
    (val: number) => Math.min(maxRaise, Math.max(minRaise, val)),
    [maxRaise, minRaise]
  );

  const draftKey = `${gameState.hand_count}:${gameState.phase}:${currentBet}:${minRaise}`;
  const streetKey = `${gameState.hand_count}:${gameState.phase}`;
  const turnKey = `${gameState.hand_count}:${gameState.phase}:${currentBet}:${heroBet}`;
  const [raiseDraft, setRaiseDraft] = useState<{ key: string; amount: number } | null>(null);
  const [inputDraft, setInputDraft] = useState<{ key: string; text: string } | null>(null);
  const [preActionDraft, setPreActionDraft] = useState<{ key: string; mode: PreActionMode } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const executedTurnRef = useRef<string>("");

  const activePreAction =
    preActionDraft && preActionDraft.key === streetKey ? preActionDraft.mode : null;

  const togglePreAction = (mode: PreActionMode) => {
    setPreActionDraft((prev) =>
      prev && prev.key === streetKey && prev.mode === mode ? null : { key: streetKey, mode }
    );
  };

  const raiseAmount =
    raiseDraft && raiseDraft.key === draftKey ? clampRaise(raiseDraft.amount) : clampRaise(minRaise);

  const setRaiseAmount = (val: number | ((prev: number) => number)) => {
    const nextVal =
      typeof val === "function"
        ? clampRaise(val(raiseDraft && raiseDraft.key === draftKey ? clampRaise(raiseDraft.amount) : minRaise))
        : clampRaise(val);
    setRaiseDraft({ key: draftKey, amount: nextVal });
    setInputDraft(null);
  };

  const useBBInput = displayUnit === "bb" && gameState.big_blind > 0;
  const formatBBInput = (chips: number) => {
    const val = Math.round((chips / gameState.big_blind) * 10) / 10;
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  };
  const displayInputValue =
    inputDraft && inputDraft.key === draftKey
      ? inputDraft.text
      : useBBInput
        ? formatBBInput(raiseAmount)
        : String(raiseAmount);

  const handleButtonClick = useCallback(
    async (action: string, amount?: number) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        await onAction(action, amount);
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, onAction]
  );

  const canRaise = !hero?.acted && heroChips > toCall && minRaise <= maxRaise;
  const canAllIn = !hero?.acted || heroChips <= toCall;

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isHeroActive || submitting) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      switch (e.key.toLowerCase()) {
        case "f":
          handleButtonClick("fold");
          break;
        case "c":
          handleButtonClick(toCall === 0 ? "check" : "call");
          break;
        case "r":
          if (canRaise && raiseAmount >= minRaise) {
            handleButtonClick("raise", raiseAmount);
          }
          break;
        case "a":
          if (canAllIn) {
            handleButtonClick("all_in");
          }
          break;
      }
    },
    [isHeroActive, submitting, toCall, canRaise, canAllIn, raiseAmount, minRaise, handleButtonClick]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    if (!isHeroActive || !activePreAction || submitting) return;
    if (executedTurnRef.current === turnKey) return;
    executedTurnRef.current = turnKey;

    let autoAction: string | null = null;
    if (activePreAction === "check_fold") {
      autoAction = toCall === 0 ? "check" : "fold";
    } else if (activePreAction === "auto_check") {
      autoAction = toCall === 0 ? "check" : null;
    } else if (activePreAction === "call_any") {
      autoAction = toCall === 0 ? "check" : "call";
    }

    Promise.resolve().then(() => {
      setPreActionDraft(null);
      if (autoAction) {
        handleButtonClick(autoAction);
      }
    });
  }, [isHeroActive, activePreAction, submitting, turnKey, toCall, handleButtonClick]);

  const potOdds = useMemo(() => {
    if (effectiveCall <= 0) return null;
    const totalPotAfterCall = gameState.pot + effectiveCall;
    return totalPotAfterCall > 0 ? Math.round((effectiveCall / totalPotAfterCall) * 100) : 0;
  }, [effectiveCall, gameState.pot]);

  const quickPresets = useMemo(() => {
    const bb = gameState.big_blind || 20;
    const presets: Array<{ label: string; val: number }> = [{ label: "Min", val: minRaise }];

    if (currentBet <= bb && minRaise < bb * 2.5 && bb * 2.5 <= maxRaise) {
      presets.push({ label: "2.5x", val: clampRaise(Math.round(bb * 2.5)) });
    }

    const halfPot = clampRaise(Math.floor(gameState.pot / 2) + currentBet);
    if (halfPot > minRaise && halfPot < maxRaise) {
      presets.push({ label: "½ pot", val: halfPot });
    }

    const threeQuarterPot = clampRaise(Math.floor((gameState.pot * 3) / 4) + currentBet);
    if (threeQuarterPot > minRaise && threeQuarterPot < maxRaise) {
      presets.push({ label: "¾ pot", val: threeQuarterPot });
    }

    const fullPot = clampRaise(gameState.pot + currentBet);
    if (fullPot > minRaise && fullPot <= maxRaise) {
      presets.push({ label: "Pot", val: fullPot });
    }

    presets.push({ label: "Max", val: maxRaise });

    const seen = new Set<number>();
    return presets.filter((p) => {
      if (seen.has(p.val)) return false;
      seen.add(p.val);
      return true;
    });
  }, [minRaise, maxRaise, currentBet, gameState.big_blind, gameState.pot, clampRaise]);

  const showCardsToggle =
    hero && !hero.sitting_out && onShowCardsToggle !== undefined ? (
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(showCards)}
        onClick={() => onShowCardsToggle(!showCards)}
        className={`h-7 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors select-none ${
          showCards
            ? "bg-accent/15 border-accent/50 text-accent"
            : "bg-subtle border-rim text-ink-muted hover:text-ink hover:border-rim-strong"
        }`}
      >
        <span
          className={`w-6 h-3.5 rounded-full p-0.5 transition-colors flex items-center ${
            showCards ? "bg-accent justify-end" : "bg-rim-strong justify-start"
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-surface shadow-sm" />
        </span>
        <span>Show cards</span>
      </button>
    ) : null;

  if (gameState.run_it_twice_pending) {
    const eligible = gameState.run_it_twice_eligible ?? [];
    const votes = gameState.run_it_twice_votes ?? {};
    const agreedCount = eligible.filter((id) => votes[id] === true).length;
    const isEligible = eligible.includes(playerId);
    const hasVoted = votes[playerId] !== undefined;

    return (
      <div className="w-full max-w-3xl mt-6 flex flex-wrap items-center justify-center gap-2.5 animate-slide-up">
        <div className="bg-surface border border-accent/40 py-2 px-4 rounded-xl flex items-center gap-2.5 text-xs font-mono text-ink">
          <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
          <span>
            Run It Twice? ({agreedCount}/{eligible.length} agreed)
          </span>
        </div>
        {isEligible && !hasVoted && onRunItTwiceVote && (
          <>
            <button
              type="button"
              onClick={() => onRunItTwiceVote(true)}
              className="h-10 px-4 rounded-xl bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold transition-colors active:scale-[0.98]"
            >
              Run Twice (2 Boards)
            </button>
            <button
              type="button"
              onClick={() => onRunItTwiceVote(false)}
              className="h-10 px-4 rounded-xl bg-surface hover:bg-elevated border border-rim-strong text-ink text-xs font-medium transition-colors active:scale-[0.98]"
            >
              Run Once
            </button>
          </>
        )}
        {isEligible && hasVoted && (
          <span className="font-mono text-[11px] text-ink-muted">
            Waiting for opponent vote...
          </span>
        )}
      </div>
    );
  }

  if (!isHeroActive) {
    const activePlayer = gameState.players.find((p) =>
      gameState.active_player_id
        ? p.id === gameState.active_player_id
        : gameState.players[gameState.active_idx]?.id === p.id
    );
    const activeName = activePlayer?.name || gameState.active_name || "opponent";
    const canPreAct = Boolean(hero && !hero.folded && !hero.all_in && !hero.sitting_out);

    return (
      <div className="w-full max-w-3xl mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <div className="bg-surface border border-rim py-2 px-3.5 rounded-xl flex items-center gap-2.5 text-xs font-mono text-ink-muted">
          <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
          <span>
            Waiting for <span className="text-ink font-medium">{activeName}</span>
          </span>
        </div>
        {canPreAct && (
          <div className="flex items-center gap-1.5">
            {PRE_ACTION_OPTIONS.map((opt) => {
              const selected = activePreAction === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => togglePreAction(opt.id)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors select-none ${
                    selected
                      ? opt.id === "check_fold"
                        ? "bg-rose-500/15 border-rose-500/45 text-rose-300"
                        : "bg-accent/15 border-accent/50 text-accent"
                      : "bg-subtle border-rim text-ink-muted hover:text-ink hover:border-rim-strong"
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded border flex items-center justify-center text-[9px] leading-none ${
                      selected
                        ? opt.id === "check_fold"
                          ? "border-rose-400 bg-rose-500/30 text-rose-200"
                          : "border-accent bg-accent/30 text-accent"
                        : "border-rim-strong"
                    }`}
                  >
                    {selected ? "✓" : ""}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}
        {showCardsToggle}
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mt-6 flex flex-col items-center gap-2.5 animate-slide-up">
      <div className="w-full flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleButtonClick("fold")}
          className="h-11 px-4 sm:px-5 rounded-xl bg-surface hover:bg-elevated border border-rim-strong hover:border-rose-500/50 text-ink hover:text-rose-400 text-sm font-medium transition-colors disabled:opacity-40 flex items-center gap-2 active:scale-[0.98]"
        >
          <span>Fold</span>
          <kbd className="hidden sm:inline-block font-mono text-[10px] text-ink-dim border border-rim px-1.5 py-0.5 rounded">
            F
          </kbd>
        </button>

        {toCall === 0 ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleButtonClick("check")}
            className="h-11 px-4 sm:px-5 rounded-xl bg-surface hover:bg-elevated border border-rim-strong hover:border-ink-muted text-ink text-sm font-medium transition-colors disabled:opacity-40 flex items-center gap-2 active:scale-[0.98]"
          >
            <span>Check</span>
            <kbd className="hidden sm:inline-block font-mono text-[10px] text-ink-dim border border-rim px-1.5 py-0.5 rounded">
              C
            </kbd>
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleButtonClick("call")}
            className="h-11 px-4 sm:px-5 rounded-xl bg-surface hover:bg-elevated border border-rim-strong hover:border-accent/60 text-ink text-sm font-medium transition-colors disabled:opacity-40 flex items-center gap-2 active:scale-[0.98]"
          >
            <span>Call</span>
            <span className="font-mono tabular-nums text-ink-muted whitespace-nowrap">
              {formatAmount(effectiveCall, gameState.big_blind, displayUnit)}
            </span>
            {potOdds !== null && (
              <span className="hidden md:inline font-mono text-[10px] text-ink-dim tabular-nums">
                ({potOdds}%)
              </span>
            )}
            <kbd className="hidden sm:inline-block font-mono text-[10px] text-ink-dim border border-rim px-1.5 py-0.5 rounded">
              C
            </kbd>
          </button>
        )}

        {canRaise && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {quickPresets.map(({ label, val }) => (
              <button
                key={label}
                type="button"
                disabled={submitting}
                onClick={() => setRaiseAmount(val)}
                className={`h-11 px-3 rounded-xl font-mono text-xs transition-colors border ${
                  raiseAmount === val
                    ? "bg-elevated border-accent text-accent"
                    : "bg-subtle hover:bg-surface border-rim text-ink-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {canRaise ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleButtonClick("raise", raiseAmount)}
            className="h-11 px-5 rounded-xl bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold transition-colors disabled:opacity-40 flex items-center gap-2 shadow-lg shadow-accent/15 active:scale-[0.98]"
          >
            <span>Raise</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {formatAmount(raiseAmount, gameState.big_blind, displayUnit)}
            </span>
            <kbd className="hidden sm:inline-block font-mono text-[10px] border border-accent-ink/25 px-1.5 py-0.5 rounded opacity-80">
              R
            </kbd>
          </button>
        ) : canAllIn ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleButtonClick("all_in")}
            className="h-11 px-5 rounded-xl bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold transition-colors disabled:opacity-40 flex items-center gap-2 shadow-lg shadow-accent/15 active:scale-[0.98]"
          >
            <span>All-In</span>
            <kbd className="hidden sm:inline-block font-mono text-[10px] border border-accent-ink/25 px-1.5 py-0.5 rounded opacity-80">
              A
            </kbd>
          </button>
        ) : (
          <span className="h-11 px-4 rounded-xl bg-subtle border border-rim text-ink-dim font-mono text-xs flex items-center">
            Re-raise locked
          </span>
        )}
      </div>

      <div className="w-full max-w-xl flex flex-wrap items-center justify-center gap-2 bg-surface/90 border border-rim rounded-xl px-3 py-2">
        {canRaise && (
          <>
            <button
              type="button"
              disabled={submitting || raiseAmount <= minRaise}
              onClick={() => setRaiseAmount((prev) => clampRaise(prev - gameState.big_blind))}
              className="w-7 h-7 rounded-lg bg-elevated hover:bg-rim disabled:opacity-35 text-ink font-mono text-sm flex items-center justify-center border border-rim transition-colors"
              title="Decrease by 1 BB"
            >
              -
            </button>
            <input
              disabled={submitting}
              type="range"
              min={minRaise}
              max={maxRaise}
              step={Math.max(1, Math.floor(gameState.big_blind / 2))}
              value={raiseAmount}
              onChange={(e) => setRaiseAmount(Number(e.target.value))}
              className="flex-1 min-w-[120px] cursor-pointer disabled:opacity-50"
            />
            <button
              type="button"
              disabled={submitting || raiseAmount >= maxRaise}
              onClick={() => setRaiseAmount((prev) => clampRaise(prev + gameState.big_blind))}
              className="w-7 h-7 rounded-lg bg-elevated hover:bg-rim disabled:opacity-35 text-ink font-mono text-sm flex items-center justify-center border border-rim transition-colors"
              title="Increase by 1 BB"
            >
              +
            </button>
            <input
              type="number"
              min={useBBInput ? Math.round((minRaise / gameState.big_blind) * 10) / 10 : minRaise}
              max={useBBInput ? Math.round((maxRaise / gameState.big_blind) * 10) / 10 : maxRaise}
              step={useBBInput ? 0.5 : 1}
              value={displayInputValue}
              disabled={submitting}
              onChange={(e) => {
                const text = e.target.value;
                setInputDraft({ key: draftKey, text });
                const parsed = Number(text);
                if (text !== "" && !Number.isNaN(parsed)) {
                  const chipVal = useBBInput ? Math.round(parsed * gameState.big_blind) : parsed;
                  setRaiseDraft({ key: draftKey, amount: chipVal });
                }
              }}
              onBlur={() => {
                setInputDraft(null);
                setRaiseDraft({ key: draftKey, amount: raiseAmount });
              }}
              className="w-20 h-7 bg-subtle border border-rim focus:border-accent rounded-lg px-2 font-mono text-xs text-ink text-right tabular-nums focus:outline-none"
            />
            {useBBInput && (
              <span className="font-mono text-[10px] text-ink-dim">BB</span>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleButtonClick("all_in")}
              className="h-7 px-2.5 rounded-lg bg-subtle hover:bg-elevated border border-rim hover:border-amber-400/50 text-amber-400 font-mono text-[11px] font-medium transition-colors"
            >
              All-In <span className="hidden sm:inline opacity-60">[A]</span>
            </button>
          </>
        )}
        {showCardsToggle}
      </div>
    </div>
  );
}
