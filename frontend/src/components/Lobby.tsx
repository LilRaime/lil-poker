import React from "react";
import { IconEye } from "./Icons";

interface LobbyProps {
  playerName: string;
  playerChips: number;
  onJoin: (e: React.FormEvent) => void;
  onReset: () => void;
  onLogout: () => void;
  onRebuy: () => void;
  isTournament?: boolean;
  isCreator?: boolean;
}

export default function Lobby({
  playerName,
  playerChips,
  onJoin,
  onReset,
  onLogout,
  onRebuy,
  isTournament = false,
  isCreator = false,
}: LobbyProps) {
  return (
    <div className="w-full max-w-3xl mt-4 bg-surface border border-rim rounded-xl px-4 sm:px-5 py-3.5 shadow-lg animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-subtle border border-rim flex items-center justify-center text-ink-muted flex-shrink-0">
            <IconEye className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                Spectating · {playerName}
              </span>
              {!isTournament && (
                <span className="font-mono text-xs text-accent tabular-nums">
                  {playerChips.toLocaleString()} chips
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Click any open seat on the table above or auto-seat below.
            </p>
          </div>
        </div>

        <form onSubmit={onJoin} className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {!isTournament && playerChips < 10 ? (
            <button
              type="button"
              onClick={onRebuy}
              className="flex-1 sm:flex-none px-4 py-2 bg-amber-400 hover:bg-amber-300 text-[#0B0D0F] font-semibold rounded-lg text-xs sm:text-sm transition-colors whitespace-nowrap"
            >
              Claim Rebuy (10,000)
            </button>
          ) : (
            <button
              type="submit"
              className="flex-1 sm:flex-none px-4 py-2 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-lg text-xs sm:text-sm transition-colors whitespace-nowrap"
            >
              Take a Seat
            </button>
          )}
          {isCreator && (
            <button
              type="button"
              onClick={onReset}
              className="px-3 py-2 bg-subtle hover:bg-elevated text-ink-muted hover:text-ink font-medium text-xs rounded-lg border border-rim transition-colors"
            >
              Reset Table
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-medium text-xs rounded-lg border border-rose-500/25 transition-colors"
          >
            Logout
          </button>
        </form>
      </div>
    </div>
  );
}
