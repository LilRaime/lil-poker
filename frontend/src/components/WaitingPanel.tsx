import { useState, useRef, useEffect } from "react";
import { GameStateResponse } from "../types";
import { BLIND_PRESETS } from "../constants";

interface WaitingPanelProps {
  gameState: GameStateResponse;
  isCreator: boolean;
  onStart: () => void;
  onReset: () => void;
  onSetBlinds: (sb: number, bb: number) => void;
  onAddBot: (botType?: string) => void;
}

export default function WaitingPanel({
  gameState,
  isCreator,
  onStart,
  onReset,
  onSetBlinds,
  onAddBot,
}: WaitingPanelProps) {
  const canStart = isCreator && gameState.players.length >= 2;
  const [collapsed, setCollapsed] = useState(true);
  const [showBotDropdown, setShowBotDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowBotDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="mb-3 sm:mb-6 w-full max-w-2xl glass-panel rounded-2xl border border-white/5 shadow-xl relative z-20">
      {/* ── Mobile compact header ── */}
      <div
        className="sm:hidden flex items-center justify-between px-4 py-2.5 cursor-pointer select-none active:bg-white/5 transition-colors"
        onClick={() => setCollapsed(!collapsed)}
      >
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">⏳ Waiting</span>
          <span className="text-xs font-bold text-slate-300">
            · {gameState.players.length} player{gameState.players.length !== 1 ? "s" : ""}
          </span>
          {!isCreator && (
            <span className="text-[10px] text-amber-400/80 font-semibold">· host controls</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canStart && (
            <button
              onClick={(e) => { e.stopPropagation(); onStart(); }}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 font-bold rounded-lg text-xs transition-colors"
            >
              Start
            </button>
          )}
          <span className="text-slate-500 text-xs transition-transform duration-200" style={{ display: "inline-block", transform: collapsed ? "rotate(0deg)" : "rotate(180deg)" }}>▼</span>
        </div>
      </div>

      <div className={`${collapsed ? "hidden" : "block"} sm:block px-4 sm:px-6 py-4 sm:py-5`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="text-left">
            <h3 className="font-bold text-slate-200 text-sm sm:text-base">Waiting to Start Game</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              At least 2 players required. Current players: {gameState.players.length}
            </p>

            {!isCreator && (
              <p className="text-xs text-amber-400/80 mt-1 flex items-center gap-1">
                <span>⏳</span> Waiting for the host to start the game…
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Blinds:</span>
              <div className="flex flex-wrap gap-1.5">
                {BLIND_PRESETS.map(([sb, bb]) => {
                  const active = gameState.small_blind === sb && gameState.big_blind === bb;
                  return (
                    <button
                      key={`${sb}-${bb}`}
                      onClick={() => isCreator && onSetBlinds(sb, bb)}
                      disabled={!isCreator}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all ${active
                        ? "bg-indigo-600/40 text-indigo-200 border-indigo-500"
                        : isCreator
                          ? "bg-slate-800 border-white/10 text-slate-300 hover:bg-slate-700 hover:text-white"
                          : "bg-slate-800/40 text-slate-600 border-white/5 cursor-not-allowed"
                        }`}
                    >
                      {sb}/{bb}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isCreator ? (
              <>
                {gameState.players.length >= 2 && (
                  <button
                    onClick={onStart}
                    disabled={!canStart}
                    className="px-4 sm:px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-bold rounded-xl text-sm shadow transition-colors whitespace-nowrap"
                  >
                    Start<span className="hidden sm:inline"> Deal</span>
                  </button>
                )}
                <button
                  onClick={onReset}
                  className="px-3.5 sm:px-4 py-2.5 bg-slate-800 hover:bg-slate-700 font-bold rounded-xl text-sm border border-white/5 transition-colors whitespace-nowrap"
                >
                  Reset<span className="hidden sm:inline"> Table</span>
                </button>
                <div className="relative" ref={dropdownRef}>
                  <button
                    onClick={() => setShowBotDropdown(!showBotDropdown)}
                    disabled={gameState.players.length >= 8}
                    className="px-3.5 sm:px-4 py-2.5 bg-purple-950/60 hover:bg-purple-900/80 disabled:opacity-50 text-purple-200 border border-purple-500/30 hover:scale-[1.02] active:scale-95 font-bold rounded-xl text-sm transition-all shadow-md flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <span>Add Bot</span>
                    <span className={`text-xs transition-transform duration-200 ${showBotDropdown ? "rotate-180" : ""}`}>▼</span>
                  </button>

                  {showBotDropdown && (
                    <div className="absolute right-0 mt-2 w-56 bg-slate-900/95 border border-purple-500/30 rounded-xl shadow-2xl backdrop-blur-md z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                      <button
                        onClick={() => {
                          onAddBot("mccfr");
                          setShowBotDropdown(false);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-amber-900/40 flex items-center gap-3 transition-colors border-b border-white/5 group"
                      >
                        <span className="text-xl text-amber-400">⚡</span>
                        <div>
                          <div className="text-sm font-bold text-amber-300 group-hover:text-amber-200">MCCFR Bot</div>
                          <div className="text-[11px] text-slate-400">Parallel CFR+ Solver</div>
                        </div>
                      </button>

                      <button
                        onClick={() => {
                          onAddBot("ppo");
                          setShowBotDropdown(false);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-emerald-900/40 flex items-center gap-3 transition-colors group"
                      >
                        <span className="text-xl">🐍</span>
                        <div>
                          <div className="text-sm font-bold text-emerald-200 group-hover:text-emerald-100">PPO Bot</div>
                          <div className="text-[11px] text-slate-400">Neural Network RL</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-800/40 rounded-xl border border-white/5">
                <span className="animate-pulse text-indigo-400 text-base">●</span>
                <span className="text-xs text-slate-400 font-semibold">Host controls game</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
