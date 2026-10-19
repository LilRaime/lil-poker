import { useEffect, useState, useCallback, useMemo } from "react";
import { GameStateResponse } from "../types";

interface ActionPanelProps {
  gameState: GameStateResponse;
  playerId: string;
  onAction: (action: string, amount?: number) => void;
}

export default function ActionPanel({ gameState, playerId, onAction }: ActionPanelProps) {
  const hero = gameState.players.find((p) => p.id === playerId);
  const isHeroActive =
    gameState.active_player_id
      ? gameState.active_player_id === playerId
      : gameState.players[gameState.active_idx]?.id === playerId;

  const currentBet = gameState.current_bet;
  const heroBet = hero?.bet || 0;
  const toCall = currentBet - heroBet;
  const heroChips = hero?.chips || 0;

  const minRaise = currentBet + gameState.big_blind;
  const maxRaise = heroChips + heroBet;
  const clampRaise = useCallback(
    (val: number) => Math.min(maxRaise, Math.max(minRaise, val)),
    [maxRaise, minRaise]
  );

  const [customRaiseAmount, setCustomRaiseAmount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const raiseAmount = customRaiseAmount !== null ? clampRaise(customRaiseAmount) : minRaise;
  const setRaiseAmount = (val: number | ((prev: number) => number)) => {
    if (typeof val === "function") {
      setCustomRaiseAmount((prev) => clampRaise(val(prev !== null ? clampRaise(prev) : minRaise)));
    } else {
      setCustomRaiseAmount(clampRaise(val));
    }
  };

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
          if (heroChips > toCall && raiseAmount >= minRaise) {
            handleButtonClick("raise", raiseAmount);
          }
          break;
        case "a":
          handleButtonClick("all_in");
          break;
      }
    },
    [isHeroActive, submitting, toCall, heroChips, raiseAmount, minRaise, handleButtonClick]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const potOdds = useMemo(() => {
    if (toCall <= 0) return null;
    const totalPotAfterCall = gameState.pot + toCall;
    return totalPotAfterCall > 0 ? Math.round((toCall / totalPotAfterCall) * 100) : 0;
  }, [toCall, gameState.pot]);

  const quickPresets = useMemo(() => {
    const bb = gameState.big_blind || 20;
    const presets: Array<{ label: string; val: number }> = [
      { label: "Min", val: minRaise },
    ];

    if (currentBet <= bb && minRaise < bb * 2.5 && bb * 2.5 <= maxRaise) {
      presets.push({ label: "2.5x", val: clampRaise(Math.round(bb * 2.5)) });
    }

    if (currentBet <= bb && minRaise < bb * 3 && bb * 3 <= maxRaise) {
      presets.push({ label: "3x", val: clampRaise(Math.round(bb * 3)) });
    }

    const halfPot = clampRaise(Math.floor(gameState.pot / 2) + currentBet);
    if (halfPot > minRaise && halfPot < maxRaise) {
      presets.push({ label: "1/2 Pot", val: halfPot });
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

  if (!isHeroActive) {
    const activePlayer = gameState.players.find((p) =>
      gameState.active_player_id
        ? p.id === gameState.active_player_id
        : gameState.players[gameState.active_idx]?.id === p.id
    );
    const activeName = activePlayer?.name || gameState.active_name || "opponent";

    return (
      <div className="bg-slate-900/60 border border-white/5 py-3.5 px-4 rounded-2xl flex items-center justify-center gap-2.5 text-center text-xs sm:text-sm font-semibold text-slate-400 backdrop-blur-sm shadow-lg">
        <span className="w-2 h-2 rounded-full bg-purple-500 animate-ping inline-block" />
        <span>
          Waiting for <span className="text-purple-300 font-bold">{activeName}</span> to act...
        </span>
      </div>
    );
  }

  const btnBaseClass =
    "relative py-3.5 px-3 sm:px-5 font-black rounded-xl text-sm sm:text-base transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed select-none active:scale-[0.97] border shadow-lg hover:shadow-xl flex items-center justify-center";

  return (
    <div className="flex flex-col space-y-3.5 animate-slide-up">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        <button
          disabled={submitting}
          onClick={() => handleButtonClick("fold")}
          className={`${btnBaseClass} bg-gradient-to-b from-rose-950/80 to-red-950/90 hover:from-rose-900/80 hover:to-red-900/90 border-red-500/40 text-red-200 hover:text-white hover:border-red-400/80`}
        >
          <span>Fold</span>
          <kbd className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-[10px] bg-black/40 border border-red-500/30 rounded font-mono text-red-300 font-normal">
            F
          </kbd>
        </button>

        {toCall === 0 ? (
          <button
            disabled={submitting}
            onClick={() => handleButtonClick("check")}
            className={`${btnBaseClass} bg-gradient-to-b from-blue-950/80 to-indigo-950/90 hover:from-blue-900/80 hover:to-indigo-900/90 border-blue-500/40 text-blue-200 hover:text-white hover:border-blue-400/80`}
          >
            <span>Check</span>
            <kbd className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-[10px] bg-black/40 border border-blue-500/30 rounded font-mono text-blue-300 font-normal">
              C
            </kbd>
          </button>
        ) : (
          <button
            disabled={submitting}
            onClick={() => handleButtonClick("call")}
            className={`${btnBaseClass} bg-gradient-to-b from-emerald-950/80 to-teal-950/90 hover:from-emerald-900/80 hover:to-teal-900/90 border-emerald-500/40 text-emerald-200 hover:text-white hover:border-emerald-400/80 flex flex-col items-center justify-center leading-tight`}
          >
            <div className="flex items-center">
              <span>Call ({toCall.toLocaleString()})</span>
              <kbd className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-[10px] bg-black/40 border border-emerald-500/30 rounded font-mono text-emerald-300 font-normal">
                C
              </kbd>
            </div>
            {potOdds !== null && (
              <span className="text-[10px] text-emerald-300/80 font-bold leading-none mt-1">
                Odds: {potOdds}% pot
              </span>
            )}
          </button>
        )}

        {heroChips > toCall && (
          <button
            disabled={submitting}
            onClick={() => handleButtonClick("raise", raiseAmount)}
            className={`${btnBaseClass} bg-gradient-to-b from-purple-950/80 to-violet-950/90 hover:from-purple-900/80 hover:to-violet-900/90 border-purple-500/40 text-purple-200 hover:text-white hover:border-purple-400/80`}
          >
            <span>Raise ({raiseAmount.toLocaleString()})</span>
            <kbd className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-[10px] bg-black/40 border border-purple-500/30 rounded font-mono text-purple-300 font-normal">
              R
            </kbd>
          </button>
        )}

        <button
          disabled={submitting}
          onClick={() => handleButtonClick("all_in")}
          className={`${btnBaseClass} bg-gradient-to-b from-amber-950/80 to-yellow-950/90 hover:from-amber-900/80 hover:to-yellow-900/90 border-amber-500/40 text-amber-200 hover:text-white hover:border-amber-400/80`}
        >
          <span>All-In</span>
          <kbd className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-[10px] bg-black/40 border border-amber-500/30 rounded font-mono text-amber-300 font-normal">
            A
          </kbd>
        </button>
      </div>

      {heroChips > toCall && minRaise <= maxRaise && (
        <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3.5 flex flex-col space-y-2.5 backdrop-blur-md shadow-xl">
          <div className="flex justify-between items-center text-2xs text-slate-400 font-bold uppercase tracking-wider">
            <span className="text-slate-400 font-mono">Min: {minRaise.toLocaleString()}</span>
            <span className="text-purple-300 font-black text-xs sm:text-sm bg-purple-950/60 border border-purple-500/30 px-3 py-0.5 rounded-full shadow-inner">
              Raise: {raiseAmount.toLocaleString()} 🪙
            </span>
            <span className="text-slate-400 font-mono">Max: {maxRaise.toLocaleString()}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting || raiseAmount <= minRaise}
              onClick={() => setRaiseAmount((prev) => clampRaise(prev - gameState.big_blind))}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-black text-sm flex items-center justify-center border border-white/10 transition-colors shadow-sm"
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
              className="flex-1 accent-purple-500 cursor-pointer disabled:opacity-50"
            />
            <button
              type="button"
              disabled={submitting || raiseAmount >= maxRaise}
              onClick={() => setRaiseAmount((prev) => clampRaise(prev + gameState.big_blind))}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-black text-sm flex items-center justify-center border border-white/10 transition-colors shadow-sm"
              title="Increase by 1 BB"
            >
              +
            </button>
          </div>

          <div className="flex justify-between gap-1.5 mt-1">
            {quickPresets.map(({ label, val }) => (
              <button
                key={label}
                disabled={submitting}
                type="button"
                onClick={() => setRaiseAmount(val)}
                className={`flex-1 py-1.5 sm:py-2 px-1 sm:px-2.5 text-[10px] sm:text-xs font-black rounded-lg transition-all border shadow-sm ${raiseAmount === val
                  ? "bg-purple-600 text-white border-purple-400 shadow-purple-500/30"
                  : "bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-white/10"
                  }`}
              >
                {label} ({val.toLocaleString()})
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

