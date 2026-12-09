import { useState, useRef, useEffect } from "react";
import { GameStateResponse } from "../types";
import { BLIND_PRESETS } from "../constants";
import { IconBot, IconChevronDown, IconPlay, IconRefresh } from "./Icons";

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
    <div className="mb-3 w-full max-w-3xl bg-surface border border-rim rounded-xl shadow-lg relative z-20">
      <div
        className="sm:hidden flex items-center justify-between px-4 py-2.5 cursor-pointer select-none"
        onClick={() => setCollapsed(!collapsed)}
      >
        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="text-ink-muted uppercase tracking-wider">Waiting</span>
          <span className="text-ink">· {gameState.players.length} players</span>
        </div>
        <div className="flex items-center gap-2">
          {canStart && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStart();
              }}
              className="px-3 py-1 bg-accent hover:bg-accent-hover text-accent-ink font-semibold rounded-lg text-xs transition-colors"
            >
              Start
            </button>
          )}
          <IconChevronDown
            className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`}
          />
        </div>
      </div>

      <div className={`${collapsed ? "hidden" : "block"} sm:block px-4 sm:px-5 py-3.5`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="text-left space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                Waiting for Deal
              </span>
              <span className="font-mono text-xs text-ink-muted">
                ({gameState.players.length}/8 seated · min 2)
              </span>
              {!isCreator && (
                <span className="font-mono text-[11px] text-amber-400">
                  · Host controls table
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-ink-dim mr-1">
                Blinds:
              </span>
              {BLIND_PRESETS.map(([sb, bb]) => {
                const active = gameState.small_blind === sb && gameState.big_blind === bb;
                return (
                  <button
                    key={`${sb}-${bb}`}
                    type="button"
                    onClick={() => isCreator && onSetBlinds(sb, bb)}
                    disabled={!isCreator}
                    className={`px-2.5 py-1 font-mono text-xs rounded-lg border transition-colors ${
                      active
                        ? "bg-accent/15 text-accent border-accent/50"
                        : isCreator
                          ? "bg-subtle border-rim text-ink-muted hover:border-rim-strong hover:text-ink"
                          : "bg-subtle/50 text-ink-dim border-rim/50 cursor-not-allowed"
                    }`}
                  >
                    {sb}/{bb}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isCreator ? (
              <>
                {gameState.players.length >= 2 && (
                  <button
                    type="button"
                    onClick={onStart}
                    disabled={!canStart}
                    className="h-9 px-4 bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-ink font-semibold rounded-lg text-xs sm:text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <IconPlay className="w-3.5 h-3.5" />
                    <span>Start Deal</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReset}
                  className="h-9 px-3 bg-subtle hover:bg-elevated border border-rim text-ink-muted hover:text-ink font-medium rounded-lg text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <IconRefresh className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <div className="relative" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setShowBotDropdown(!showBotDropdown)}
                    disabled={gameState.players.length >= 8}
                    className="h-9 px-3 bg-subtle hover:bg-elevated disabled:opacity-40 text-ink border border-rim-strong font-medium rounded-lg text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <IconBot className="w-3.5 h-3.5 text-accent" />
                    <span>Add Bot</span>
                    <IconChevronDown
                      className={`w-3.5 h-3.5 text-ink-muted transition-transform duration-150 ${
                        showBotDropdown ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showBotDropdown && (
                    <div className="absolute right-0 mt-1.5 w-52 bg-surface border border-rim-strong rounded-xl shadow-2xl z-50 overflow-hidden animate-fade-in">
                      <button
                        type="button"
                        onClick={() => {
                          onAddBot("mccfr");
                          setShowBotDropdown(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-elevated transition-colors border-b border-rim"
                      >
                        <div className="text-xs font-semibold text-ink">MCCFR Bot</div>
                        <div className="font-mono text-[10px] text-ink-muted">Parallel CFR+ Solver</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onAddBot("ppo");
                          setShowBotDropdown(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-elevated transition-colors"
                      >
                        <div className="text-xs font-semibold text-ink">PPO Bot</div>
                        <div className="font-mono text-[10px] text-ink-muted">Neural Network RL</div>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-subtle rounded-lg border border-rim">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                <span className="font-mono text-[11px] text-ink-muted">Waiting for host</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
