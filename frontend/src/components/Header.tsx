import { useEffect, useRef, useState } from "react";
import { GameStateResponse, PlayerStatus } from "../types";
import { ConnectionState } from "../hooks/usePokerSocket";
import { FeltTheme } from "../hooks/useTheme";
import {
  IconArrowLeft,
  IconChart,
  IconCheck,
  IconCopy,
  IconEye,
  IconLogOut,
  IconMessage,
  IconSliders,
} from "./Icons";

interface HeaderProps {
  gameState: GameStateResponse | null;
  isAuthenticated: boolean;
  playerName: string;
  hero: PlayerStatus | undefined;
  connectionState: ConnectionState;
  onSitToggle: () => void;
  onLeave: () => void;
  autoRebuy: boolean;
  setAutoRebuy: (val: boolean) => void;
  currentRoomId: string | null;
  onLeaveRoom: () => void;
  onStandUp: () => void;
  feltTheme: FeltTheme;
  onSelectFeltTheme: (theme: FeltTheme) => void;
  onOpenDashboard: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
  unreadChatCount: number;
}

const FELT_OPTIONS: Array<{ id: FeltTheme; label: string; dotClass: string }> = [
  { id: "charcoal", label: "Charcoal", dotClass: "bg-[#2B323A]" },
  { id: "emerald", label: "Emerald", dotClass: "bg-emerald-500" },
  { id: "sapphire", label: "Sapphire", dotClass: "bg-sky-500" },
  { id: "burgundy", label: "Burgundy", dotClass: "bg-rose-500" },
];

export default function Header({
  gameState,
  isAuthenticated,
  playerName,
  hero,
  connectionState,
  onSitToggle,
  onLeave,
  autoRebuy,
  setAutoRebuy,
  currentRoomId,
  onLeaveRoom,
  onStandUp,
  feltTheme,
  onSelectFeltTheme,
  onOpenDashboard,
  chatOpen,
  onToggleChat,
  unreadChatCount,
}: HeaderProps) {
  const [timeUntilRaise, setTimeUntilRaise] = useState<string | null>(null);
  const [turnSecsLeft, setTurnSecsLeft] = useState<number>(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const blindsRaiseDeadline = gameState?.blinds_raise_deadline;
  const phase = gameState?.phase;
  const actionDeadline = gameState?.action_deadline;

  useEffect(() => {
    if (!blindsRaiseDeadline || phase === "Waiting") {
      return;
    }

    const updateTimer = () => {
      const remainingMs = blindsRaiseDeadline - Date.now();
      if (remainingMs <= 0) {
        setTimeUntilRaise("00:00");
        return;
      }
      const totalSeconds = Math.floor(remainingMs / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      setTimeUntilRaise(
        `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`
      );
    };

    const initId = setTimeout(updateTimer, 0);
    const interval = setInterval(updateTimer, 1000);
    return () => {
      clearTimeout(initId);
      clearInterval(interval);
    };
  }, [blindsRaiseDeadline, phase]);

  useEffect(() => {
    if (!actionDeadline || phase === "Waiting") {
      return;
    }

    const updateTurnTimer = () => {
      const remaining = Math.max(0, Math.ceil((actionDeadline - Date.now()) / 1000));
      setTurnSecsLeft(remaining);
    };

    const initId = setTimeout(updateTurnTimer, 0);
    const interval = setInterval(updateTurnTimer, 250);
    return () => {
      clearTimeout(initId);
      clearInterval(interval);
    };
  }, [actionDeadline, phase]);

  const displayTimeUntilRaise = !blindsRaiseDeadline || phase === "Waiting" ? null : timeUntilRaise;

  const activePlayer = gameState?.players.find((p) =>
    gameState.active_player_id
      ? p.id === gameState.active_player_id
      : gameState.players[gameState.active_idx]?.id === p.id
  );
  const isHeroTurn = Boolean(
    hero && gameState && gameState.phase !== "Waiting" && activePlayer?.id === hero.id
  );
  const formattedTurnTimer = `00:${Math.max(0, turnSecsLeft).toString().padStart(2, "0")}`;

  const handleCopyRoom = () => {
    if (!currentRoomId) return;
    navigator.clipboard.writeText(currentRoomId).then(() => {
      setCopiedRoom(true);
      setTimeout(() => setCopiedRoom(false), 1500);
    });
  };

  return (
    <header className="border-b border-rim/70 bg-canvas/90 backdrop-blur-sm px-3 sm:px-6 h-14 flex justify-between items-center z-30 sticky top-0">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {currentRoomId && (
          <button
            type="button"
            onClick={onLeaveRoom}
            className="w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-rim flex items-center justify-center text-ink-muted hover:text-ink transition-colors flex-shrink-0"
            title="Back to Lobby"
          >
            <IconArrowLeft className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full flex-shrink-0 ${
              connectionState === "connected"
                ? "bg-accent"
                : connectionState === "connecting"
                  ? "bg-amber-400 animate-pulse"
                  : "bg-rose-500"
            }`}
            title={`Connection: ${connectionState}`}
          />

          {currentRoomId && (
            <button
              type="button"
              onClick={handleCopyRoom}
              className="flex items-center gap-1.5 font-mono text-xs sm:text-[13px] text-ink hover:text-accent transition-colors truncate"
              title="Copy room code"
            >
              <span>#{currentRoomId}</span>
              {copiedRoom ? (
                <IconCheck className="w-3.5 h-3.5 text-accent flex-shrink-0" />
              ) : (
                <IconCopy className="w-3 h-3 text-ink-dim flex-shrink-0" />
              )}
            </button>
          )}

          {gameState && (
            <div className="hidden md:flex items-center gap-2 font-mono text-xs text-ink-muted">
              <span className="text-rim-strong">·</span>
              <span className="text-ink tabular-nums">
                NL Hold&apos;em {gameState.small_blind}/{gameState.big_blind}
              </span>
              {displayTimeUntilRaise && gameState.next_small_blind !== undefined && (
                <span className="text-[11px] text-ink-dim tabular-nums">
                  ({displayTimeUntilRaise} →{" "}
                  {gameState.next_small_blind === gameState.small_blind
                    ? "cap"
                    : `${gameState.next_small_blind}/${gameState.next_big_blind}`}
                  )
                </span>
              )}
              <span className="text-rim-strong">·</span>
              <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-rim bg-surface text-ink-muted">
                {gameState.starting_chips > 0 ? "Tournament" : "Cash"}
              </span>
              {gameState.observer_count > 0 && (
                <span className="flex items-center gap-1 text-[11px] text-ink-dim tabular-nums">
                  <IconEye className="w-3.5 h-3.5" />
                  {gameState.observer_count}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {isAuthenticated && (
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          {gameState && gameState.phase !== "Waiting" && activePlayer && (
            <div
              className={`hidden sm:flex items-center gap-2 font-mono text-xs sm:text-[13px] tabular-nums mr-1 ${
                isHeroTurn ? "text-accent font-medium" : "text-ink-muted"
              }`}
            >
              <span>{isHeroTurn ? "Your turn" : `${activePlayer.name}'s turn`}</span>
              {actionDeadline > 0 && (
                <>
                  <span className="opacity-50">·</span>
                  <span>{formattedTurnTimer}</span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDashboard}
            className="h-8 px-2.5 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Player Analytics"
          >
            <IconChart className="w-3.5 h-3.5 text-accent" />
            <span className="hidden sm:inline">Stats</span>
          </button>

          {currentRoomId && (
            <button
              type="button"
              onClick={onToggleChat}
              className={`relative h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                chatOpen
                  ? "bg-accent/15 border-accent/40 text-accent"
                  : "bg-surface hover:bg-elevated border-rim text-ink-muted hover:text-ink"
              }`}
              title="Toggle Activity Drawer"
            >
              <IconMessage className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Activity</span>
              {unreadChatCount > 0 && !chatOpen && (
                <span className="px-1.5 py-0.5 rounded-full bg-accent text-accent-ink font-mono text-[10px] font-semibold leading-tight tabular-nums">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}

          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors ${
                settingsOpen
                  ? "bg-elevated border-rim-strong text-ink"
                  : "bg-surface hover:bg-elevated border-rim text-ink-muted hover:text-ink"
              }`}
              title="Table Settings & Account"
            >
              <IconSliders className="w-4 h-4" />
            </button>

            {settingsOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-surface border border-rim-strong rounded-xl shadow-2xl p-3 space-y-3 z-50 animate-fade-in">
                <div className="flex items-center justify-between border-b border-rim pb-2.5">
                  <div className="text-xs font-semibold text-ink truncate">{playerName}</div>
                  {hero && (
                    <div className="font-mono text-[11px] text-accent tabular-nums flex-shrink-0">
                      {hero.chips.toLocaleString()} chips
                    </div>
                  )}
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim mb-1.5">
                    Table Felt
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {FELT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectFeltTheme(opt.id)}
                        className={`py-1.5 rounded-lg border flex flex-col items-center gap-1 text-[10px] transition-colors ${
                          feltTheme === opt.id
                            ? "border-accent bg-accent/10 text-ink"
                            : "border-rim bg-subtle text-ink-muted hover:border-rim-strong"
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full border border-white/20 ${opt.dotClass}`} />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {hero && (
                  <div className="space-y-1.5 border-t border-rim pt-2.5">
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-subtle border border-rim cursor-pointer hover:border-rim-strong transition-colors">
                      <span className="text-xs text-ink">Auto-Rebuy</span>
                      <input
                        type="checkbox"
                        checked={autoRebuy}
                        onChange={(e) => setAutoRebuy(e.target.checked)}
                        className="accent-[#19E28C] rounded"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSitToggle();
                          setSettingsOpen(false);
                        }}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                          hero.sitting_out
                            ? "bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25"
                            : "bg-subtle text-ink border-rim hover:border-rim-strong"
                        }`}
                      >
                        {hero.sitting_out ? "Sit In" : "Sit Out"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onStandUp();
                          setSettingsOpen(false);
                        }}
                        className="py-1.5 px-2.5 rounded-lg text-xs font-medium border border-rim bg-subtle text-ink-muted hover:text-rose-400 hover:border-rose-500/30 transition-colors"
                      >
                        Stand Up
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex gap-1.5 border-t border-rim pt-2.5">
                  {currentRoomId && (
                    <button
                      type="button"
                      onClick={() => {
                        onLeaveRoom();
                        setSettingsOpen(false);
                      }}
                      className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium bg-subtle hover:bg-elevated border border-rim text-ink-muted hover:text-ink transition-colors"
                    >
                      Leave Room
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onLeave();
                      setSettingsOpen(false);
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <IconLogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
