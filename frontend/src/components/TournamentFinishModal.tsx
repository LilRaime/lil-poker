import { useState } from "react";
import { TournamentResult } from "../types";
import { IconEye, IconTrophy } from "./Icons";

interface TournamentFinishModalProps {
  result: TournamentResult;
  isCreator: boolean;
  currentUserId: string;
  onRematch: () => void;
  onLeaveRoom: () => void;
}

const RANK_STYLE: Record<number, { ring: string; badge: string; label: string }> = {
  1: {
    ring: "border-amber-400/60 bg-amber-500/10",
    badge: "bg-amber-400/20 text-amber-300 border-amber-400/50",
    label: "1st",
  },
  2: {
    ring: "border-slate-300/40 bg-slate-300/5",
    badge: "bg-slate-300/15 text-slate-200 border-slate-300/40",
    label: "2nd",
  },
  3: {
    ring: "border-orange-400/40 bg-orange-500/10",
    badge: "bg-orange-400/15 text-orange-300 border-orange-400/40",
    label: "3rd",
  },
};

export default function TournamentFinishModal({
  result,
  isCreator,
  currentUserId,
  onRematch,
  onLeaveRoom,
}: TournamentFinishModalProps) {
  const [minimized, setMinimized] = useState(false);
  const champion = result.standings[0];
  const podium = result.standings.slice(0, 3);

  if (minimized) {
    return (
      <div className="fixed bottom-16 sm:bottom-5 left-3 right-3 sm:left-5 sm:right-auto sm:w-80 z-30 bg-surface p-3.5 rounded-xl shadow-2xl border border-amber-400/50 flex flex-col gap-2.5 animate-slide-up">
        <div className="flex items-center justify-between border-b border-rim pb-2">
          <span className="flex items-center gap-1.5 text-amber-400 font-mono text-xs uppercase tracking-wider font-medium">
            <IconTrophy className="w-3.5 h-3.5" />
            <span>Tournament Over</span>
          </span>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="font-mono text-[10px] px-2 py-1 rounded-md bg-subtle hover:bg-elevated text-ink-muted hover:text-ink border border-rim uppercase tracking-wider transition-colors"
          >
            Standings
          </button>
        </div>
        {champion && (
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink truncate">1st · {champion.player_name}</span>
            <span className="font-mono text-accent tabular-nums">{champion.chips.toLocaleString()}</span>
          </div>
        )}
        {isCreator && (
          <button
            type="button"
            onClick={onRematch}
            className="w-full py-2 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-lg text-xs transition-colors"
          >
            Rematch
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-canvas/85 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-2xl bg-surface border border-rim-strong rounded-2xl shadow-2xl p-5 sm:p-6 flex flex-col gap-5 relative">
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="absolute top-4 right-4 font-mono text-[11px] text-ink-muted hover:text-ink bg-subtle hover:bg-elevated px-2.5 py-1.5 rounded-lg border border-rim flex items-center gap-1.5 transition-colors"
        >
          <IconEye className="w-3.5 h-3.5" />
          <span>Table</span>
        </button>

        <div className="flex flex-col items-center text-center gap-1.5 pt-1">
          <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-400 flex items-center justify-center">
            <IconTrophy className="w-5 h-5" />
          </div>
          <h2 className="font-mono text-sm uppercase tracking-widest text-ink font-semibold">
            Tournament Complete
          </h2>
          <p className="font-mono text-[11px] text-ink-muted">
            {result.hands_played} hand{result.hands_played !== 1 ? "s" : ""} played
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {podium.map((p) => {
            const style = RANK_STYLE[p.rank] ?? RANK_STYLE[3];
            const isHero = p.player_id === currentUserId;
            const vpip = p.hands_played > 0 ? Math.round((p.hands_vpip / p.hands_played) * 100) : 0;
            return (
              <div
                key={p.player_id}
                className={`rounded-xl border p-3.5 flex flex-col gap-1.5 ${style.ring}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${style.badge}`}>
                    {style.label}
                  </span>
                  {isHero && <span className="font-mono text-[10px] text-accent">you</span>}
                </div>
                <div className="text-sm font-semibold text-ink truncate">{p.player_name}</div>
                <div className="font-mono text-xs text-accent tabular-nums">
                  {p.chips.toLocaleString()} chips
                </div>
                <div className="font-mono text-[10px] text-ink-dim tabular-nums">
                  {p.hands_played}h · VPIP {vpip}% · Max {p.biggest_pot_won.toLocaleString()}
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-rim font-mono text-[10px] uppercase tracking-wider text-ink-dim">
                <th className="py-2 px-3">Rank</th>
                <th className="py-2 px-3">Player</th>
                <th className="py-2 px-3 text-right">Hands</th>
                <th className="py-2 px-3 text-right">VPIP</th>
                <th className="py-2 px-3 text-right">Best Pot</th>
                <th className="py-2 px-3 text-right">Chips</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rim/60 font-mono text-xs tabular-nums">
              {result.standings.map((p) => {
                const vpip = p.hands_played > 0 ? Math.round((p.hands_vpip / p.hands_played) * 100) : 0;
                const isHero = p.player_id === currentUserId;
                return (
                  <tr key={p.player_id} className={isHero ? "bg-accent/10 text-ink" : "text-ink-muted"}>
                    <td className="py-2 px-3 font-semibold text-ink">#{p.rank}</td>
                    <td className="py-2 px-3 font-sans text-xs text-ink font-medium">{p.player_name}</td>
                    <td className="py-2 px-3 text-right">{p.hands_played}</td>
                    <td className="py-2 px-3 text-right">{vpip}%</td>
                    <td className="py-2 px-3 text-right">{p.biggest_pot_won.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right text-accent">{p.chips.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {isCreator ? (
            <button
              type="button"
              onClick={onRematch}
              className="flex-1 py-2.5 px-4 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-xl text-sm transition-colors"
            >
              Rematch
            </button>
          ) : (
            <div className="flex-1 py-2.5 px-4 bg-subtle rounded-xl border border-rim flex items-center justify-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="font-mono text-xs text-ink-muted">Waiting for host rematch...</span>
            </div>
          )}
          <button
            type="button"
            onClick={onLeaveRoom}
            className="py-2.5 px-5 bg-subtle hover:bg-elevated border border-rim text-ink-muted hover:text-ink font-medium rounded-xl text-sm transition-colors"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    </div>
  );
}
