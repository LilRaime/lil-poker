import { useEffect, useState } from "react";
import { WinnerStatus } from "../types";
import Card from "./Card";
import { IconEye, IconTrophy } from "./Icons";
import { DisplayUnit, formatSignedAmount } from "../utils/formatChips";

interface WinnersOverlayProps {
  lastWinners: WinnerStatus[];
  onStartGame: () => void;
  onResetGame: () => void;
  isCreator: boolean;
  autoDealDeadline?: number;
  canRabbitHunt?: boolean;
  onRabbitHunt?: () => void;
  bigBlind?: number;
  displayUnit?: DisplayUnit;
}

export default function WinnersOverlay({
  lastWinners,
  onStartGame,
  onResetGame,
  isCreator,
  autoDealDeadline,
  canRabbitHunt,
  onRabbitHunt,
  bigBlind = 0,
  displayUnit = "chips",
}: WinnersOverlayProps) {
  const [isMinimized, setIsMinimized] = useState(true);
  const [autoDealSecs, setAutoDealSecs] = useState(0);

  useEffect(() => {
    if (!autoDealDeadline) {
      return;
    }
    const tick = () => {
      setAutoDealSecs(Math.max(0, Math.ceil((autoDealDeadline - Date.now()) / 1000)));
    };
    const initId = setTimeout(tick, 0);
    const interval = setInterval(tick, 250);
    return () => {
      clearTimeout(initId);
      clearInterval(interval);
    };
  }, [autoDealDeadline]);

  const showAutoDeal = Boolean(autoDealDeadline && autoDealSecs > 0);

  if (isMinimized) {
    return (
      <div className="fixed bottom-16 sm:bottom-5 left-3 right-3 sm:left-5 sm:right-auto sm:w-80 z-30 bg-surface p-3.5 rounded-xl shadow-2xl border border-amber-500/40 flex flex-col space-y-2.5 animate-slide-up">
        <div className="flex justify-between items-center border-b border-rim pb-2">
          <span className="flex items-center gap-1.5 text-amber-400 font-mono text-xs uppercase tracking-wider font-medium">
            <IconTrophy className="w-3.5 h-3.5" />
            <span>Hand Result</span>
          </span>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="font-mono text-[10px] px-2 py-1 rounded-md bg-subtle hover:bg-elevated text-ink-muted hover:text-ink border border-rim transition-colors uppercase tracking-wider"
          >
            Expand
          </button>
        </div>

        <div className="flex flex-col space-y-1.5">
          {lastWinners.map((winner, idx) => (
            <div key={idx} className="text-xs flex flex-col border-b border-rim/60 last:border-b-0 pb-1.5 last:pb-0">
              <div className="flex justify-between items-center gap-2">
                <span className="font-medium text-ink truncate flex items-center gap-1.5">
                  {winner.board && (
                    <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded border border-accent/30 bg-accent/10 text-accent">
                      B{winner.board}
                    </span>
                  )}
                  <span className="truncate">{winner.player_name}</span>
                </span>
                <span className="font-mono text-accent font-semibold tabular-nums">
                  {formatSignedAmount(winner.amount, bigBlind, displayUnit)}
                </span>
              </div>
              {winner.hand_rank && (
                <span className="font-mono text-[10px] text-ink-muted mt-0.5">
                  {winner.hand_rank}
                </span>
              )}
            </div>
          ))}
        </div>

        {canRabbitHunt && onRabbitHunt && (
          <button
            type="button"
            onClick={onRabbitHunt}
            className="w-full py-1.5 bg-subtle hover:bg-elevated border border-accent/40 text-accent font-mono text-[11px] uppercase tracking-wider rounded-lg transition-colors"
          >
            Rabbit Hunt
          </button>
        )}

        {isCreator ? (
          <button
            type="button"
            onClick={onStartGame}
            className="w-full py-2 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-lg text-xs transition-colors active:scale-[0.98]"
          >
            {showAutoDeal ? `Start Next Deal (${autoDealSecs}s)` : "Start Next Deal"}
          </button>
        ) : (
          <div className="w-full py-1.5 px-3 bg-subtle rounded-lg border border-rim flex items-center justify-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-mono text-[10px] text-ink-muted">
              {showAutoDeal ? `Auto-dealing in ${autoDealSecs}s...` : "Waiting for next deal..."}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-canvas/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-surface border border-rim-strong rounded-2xl shadow-2xl p-6 flex flex-col items-center relative animate-slide-up">
        <button
          type="button"
          onClick={() => setIsMinimized(true)}
          className="absolute top-4 right-4 font-mono text-[11px] text-ink-muted hover:text-ink transition-colors bg-subtle hover:bg-elevated px-2.5 py-1.5 rounded-lg border border-rim flex items-center gap-1.5"
          title="Minimize overlay to inspect table"
        >
          <IconEye className="w-3.5 h-3.5" />
          <span>Table</span>
        </button>

        <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mb-2">
          <IconTrophy className="w-5 h-5" />
        </div>
        <h3 className="font-mono text-sm uppercase tracking-widest text-ink font-semibold">
          Hand Winner
        </h3>

        <div className="w-full space-y-3 mt-4">
          {lastWinners.map((winner, idx) => (
            <div
              key={idx}
              className="bg-subtle border border-rim rounded-xl p-4 flex flex-col items-center"
            >
              <div className="font-semibold text-ink text-base flex items-center gap-2">
                {winner.board && (
                  <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded border border-accent/30 bg-accent/10 text-accent">
                    Board {winner.board}
                  </span>
                )}
                <span>{winner.player_name}</span>
                <span className="font-mono text-accent tabular-nums">
                  +{winner.amount.toLocaleString()}
                </span>
              </div>

              {winner.hand_rank && (
                <div className="font-mono text-[11px] text-ink-muted mt-1 bg-surface border border-rim px-2.5 py-0.5 rounded-full">
                  {winner.hand_rank}
                </div>
              )}

              {winner.hand_cards && winner.hand_cards.length > 0 && (
                <div className="flex space-x-1.5 mt-3">
                  {winner.hand_cards.map((card, cardIdx) => (
                    <Card key={cardIdx} cardStr={card} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {canRabbitHunt && onRabbitHunt && (
          <button
            type="button"
            onClick={onRabbitHunt}
            className="w-full py-1.5 bg-subtle hover:bg-elevated border border-accent/40 text-accent font-mono text-[11px] uppercase tracking-wider rounded-lg transition-colors"
          >
            Rabbit Hunt
          </button>
        )}

        {isCreator ? (
          <div className="flex gap-2.5 w-full mt-5">
            <button
              type="button"
              onClick={onStartGame}
              className="flex-1 py-2.5 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-xl text-sm transition-colors active:scale-[0.98]"
            >
              {showAutoDeal ? `Start Next Deal (${autoDealSecs}s)` : "Start Next Deal"}
            </button>
            <button
              type="button"
              onClick={onResetGame}
              className="flex-1 py-2.5 bg-subtle hover:bg-elevated font-medium rounded-xl text-sm border border-rim text-ink-muted hover:text-ink transition-colors"
            >
              Reset Table
            </button>
          </div>
        ) : (
          <div className="w-full mt-5 py-3 px-4 bg-subtle rounded-xl border border-rim flex items-center justify-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-mono text-xs text-ink-muted">Waiting for host to start next deal...</span>
          </div>
        )}
      </div>
    </div>
  );
}
