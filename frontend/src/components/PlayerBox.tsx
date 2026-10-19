import { useEffect, useState, memo, useMemo } from "react";
import { PlayerStatus } from "../types";
import Card from "./Card";
import { getPlayerColor } from "../utils/playerColors";

interface PlayerBoxProps {
  player: PlayerStatus;
  isPlayerActive: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  phase: string;
  actionDeadline?: number;
  winningCards?: string[];
  dealDelayStart?: number;
  activePlayerCount?: number;
  positionIndex: number;
  scale?: number;
  isCreator?: boolean;
  onKick?: (uuid: string) => void;
  currentUserId?: string;
  isWinner?: boolean;
}

const scalePx = (base: number, min: number, scale: number): string | undefined => {
  if (scale === 1) return undefined;
  return `${Math.max(min, base * scale) / scale}px`;
};

const getLayoutConfig = (positionIndex: number) => {
  switch (positionIndex) {
    case 0:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-[calc(100%+88px)] left-1/2 -translate-x-1/2 z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-16 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-top backdrop-blur-sm",
      };
    case 1:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-16 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-top backdrop-blur-sm",
      };
    case 2:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-1/2 -translate-y-1/2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-bottom backdrop-blur-sm",
      };
    case 3:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-bottom backdrop-blur-sm",
      };
    case 4:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 z-30 whitespace-nowrap text-center",
        bet: "absolute top-[calc(100%+88px)] left-1/2 -translate-x-1/2 z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-bottom backdrop-blur-sm",
      };
    case 5:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-bottom backdrop-blur-sm",
      };
    case 6:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-1/2 -translate-y-1/2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-bottom backdrop-blur-sm",
      };
    case 7:
    default:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-16 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-purple-500/50 rounded-2xl px-3 py-1.5 text-lg shadow-2xl animate-bounce z-30 reaction-bubble-top backdrop-blur-sm",
      };
  }
};

const PlayerBoxComponent = function PlayerBox({
  player,
  isPlayerActive,
  isDealer,
  isSmallBlind,
  isBigBlind,
  phase,
  actionDeadline,
  winningCards,
  dealDelayStart = 0,
  activePlayerCount = 1,
  positionIndex,
  scale = 1,
  isCreator = false,
  onKick,
  currentUserId,
  isWinner = false,
}: PlayerBoxProps) {
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [totalTime, setTotalTime] = useState<number>(20);
  const [showStatsMobile, setShowStatsMobile] = useState<boolean>(false);

  useEffect(() => {
    if (!isPlayerActive || !actionDeadline) {
      return;
    }

    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((actionDeadline - Date.now()) / 1000));
      setTimeLeft(remaining);
    };

    const timerId = setTimeout(() => {
      const remainingMs = actionDeadline - Date.now();
      setTotalTime(Math.max(1, Math.round(remainingMs / 1000)));
      updateTimer();
    }, 0);

    const interval = setInterval(updateTimer, 250);

    return () => {
      clearTimeout(timerId);
      clearInterval(interval);
    };
  }, [isPlayerActive, actionDeadline]);

  const effectiveTimeLeft = isPlayerActive && actionDeadline ? timeLeft : 0;
  const timerPercentage = totalTime > 0 ? Math.min(100, Math.max(0, (effectiveTimeLeft / totalTime) * 100)) : 0;

  const color = getPlayerColor(player.id);
  const cfg = getLayoutConfig(positionIndex);

  const initials = useMemo(() => {
    const trimmed = player.name.trim();
    if (!trimmed) return "P";
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
  }, [player.name]);

  const styles = useMemo(() => {
    if (scale === 1) return {};

    const dSize = scalePx(24, 16, scale);
    const dOffset = scalePx(-8, -8, scale);
    const kOffset = scalePx(-6, -6, scale);

    return {
      box: {
        width: scalePx(136, 88, scale),
        minHeight: scalePx(74, 52, scale),
      },
      avatar: {
        width: scalePx(26, 18, scale),
        height: scalePx(26, 18, scale),
        fontSize: scalePx(11, 8, scale),
      },
      name: {
        fontSize: scalePx(14, 9.5, scale),
      },
      chips: {
        fontSize: scalePx(12, 8.5, scale),
      },
      badge: {
        fontSize: scalePx(9.5, 7.5, scale),
        paddingLeft: scalePx(6, 3, scale),
        paddingRight: scalePx(6, 3, scale),
        paddingTop: scalePx(2, 1, scale),
        paddingBottom: scalePx(2, 1, scale),
        marginTop: scalePx(4, 2, scale),
      },
      dealerBtn: {
        width: dSize,
        height: dSize,
        fontSize: scalePx(10, 8, scale),
        top: dOffset,
        right: dOffset,
      },
      blindBtn: {
        width: dSize,
        height: dSize,
        fontSize: scalePx(10, 8, scale),
        top: dOffset,
        left: dOffset,
      },
      kickBtn: {
        width: scalePx(18, 12, scale),
        height: scalePx(18, 12, scale),
        bottom: kOffset,
        right: kOffset,
      },
      betLabel: {
        fontSize: scalePx(11, 9.5, scale),
        paddingLeft: scalePx(10, 6, scale),
        paddingRight: scalePx(10, 6, scale),
        paddingTop: scalePx(4, 2, scale),
        paddingBottom: scalePx(4, 2, scale),
      },
      handRankLabel: {
        fontSize: scalePx(9.5, 8.5, scale),
        paddingLeft: scalePx(10, 6, scale),
        paddingRight: scalePx(10, 6, scale),
        paddingTop: scalePx(4, 2, scale),
        paddingBottom: scalePx(4, 2, scale),
        borderRadius: scalePx(8, 4, scale),
      },
    };
  }, [scale]);

  const hasHoleCards = player.hole && player.hole.length > 0;

  return (
    <div className="flex flex-col items-center group relative select-none">
      <div
        className={`${cfg.tooltip} ${
          showStatsMobile ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
        } bg-slate-900/95 backdrop-blur-md border border-purple-500/30 rounded-xl p-3.5 shadow-2xl z-40 text-xs font-bold text-slate-300 w-52 transition-all duration-200 flex flex-col space-y-2`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
          <span className="text-slate-100 font-black uppercase tracking-wider text-[10px]">
            Session Stats
          </span>
          <span className="text-[10px] text-purple-400 font-mono">#{player.seat + 1}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-400">Hands Played:</span>
          <span className="font-mono text-slate-100">{player.hands_played}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-400">VPIP:</span>
          <span className="font-mono font-bold text-emerald-400">
            {player.hands_played > 0
              ? `${Math.round((player.hands_vpip / player.hands_played) * 100)}%`
              : "0%"}
          </span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-400">Max Pot Won:</span>
          <span className="text-amber-400 font-mono font-bold">
            {player.biggest_pot_won.toLocaleString()} 🪙
          </span>
        </div>
      </div>

      {player.reaction && (
        <div className={cfg.reaction}>
          {player.reaction}
        </div>
      )}

      <div
        onClick={() => setShowStatsMobile((prev) => !prev)}
        style={styles.box}
        className={`w-32 sm:w-36 rounded-2xl pt-2 pb-2.5 px-2.5 flex flex-col items-center justify-center transition-all duration-300 shadow-xl relative cursor-pointer ${
          isWinner
            ? "bg-amber-950/80 border-2 border-amber-400 winner-glow text-amber-100"
            : isPlayerActive
              ? `bg-purple-950/85 border-2 ${color.border} active-turn-glow text-white`
              : player.sitting_out
                ? "bg-slate-950/60 border border-white/5 opacity-40 text-slate-500"
                : player.folded
                  ? "bg-slate-900/40 border border-white/5 opacity-55 text-slate-500"
                  : `bg-slate-900/90 border ${color.border} border-opacity-30 hover:border-opacity-60 text-slate-200 backdrop-blur-sm`
        }`}
      >
        {isCreator && player.id !== currentUserId && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onKick?.(player.id);
            }}
            style={styles.kickBtn}
            className="absolute -bottom-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600/90 hover:bg-red-500 text-white flex items-center justify-center shadow-lg border border-red-400/80 hover:scale-110 active:scale-95 transition-all z-30"
            title="Kick Player"
          >
            <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}

        {isDealer && (
          <div
            style={styles.dealerBtn}
            className="absolute -top-2 -right-2 w-6 h-6 bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 text-[10px] font-black flex items-center justify-center rounded-full border-2 border-slate-900 shadow-lg animate-bet-pop z-30"
            title="Dealer"
          >
            D
          </div>
        )}

        {isSmallBlind && (
          <div
            style={styles.blindBtn}
            className="absolute -top-2 -left-2 w-6 h-6 bg-gradient-to-br from-blue-400 to-indigo-600 text-white text-[9px] font-black flex items-center justify-center rounded-full border-2 border-slate-900 shadow-lg animate-bet-pop z-30"
            title="Small Blind"
          >
            SB
          </div>
        )}

        {isBigBlind && (
          <div
            style={styles.blindBtn}
            className="absolute -top-2 -left-2 w-6 h-6 bg-gradient-to-br from-rose-500 to-red-700 text-white text-[9px] font-black flex items-center justify-center rounded-full border-2 border-slate-900 shadow-lg animate-bet-pop z-30"
            title="Big Blind"
          >
            BB
          </div>
        )}

        <div className="flex items-center gap-1.5 max-w-full">
          <div
            style={styles.avatar}
            className={`w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center font-black text-[9px] border shadow-sm ${
              isPlayerActive
                ? `${color.bg} ${color.border} text-white ring-1 ring-purple-400`
                : `${color.bg} ${color.border} ${color.text}`
            }`}
          >
            {initials}
          </div>
          <span
            style={styles.name}
            className="text-xs sm:text-sm font-extrabold truncate leading-tight tracking-wide"
            title={player.name}
          >
            {player.name}
          </span>
        </div>

        <div
          style={styles.chips}
          className="text-xs sm:text-sm font-black mt-0.5 text-amber-300/90 flex items-center gap-1 whitespace-nowrap"
        >
          <span className="text-xs">🪙</span>
          <span className="font-mono">{player.chips.toLocaleString()}</span>
        </div>

        {player.sitting_out ? (
          <span
            style={styles.badge}
            className="text-[9px] sm:text-[10px] uppercase tracking-wider bg-amber-600/30 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full mt-1 font-black shadow-sm"
          >
            SIT OUT
          </span>
        ) : player.all_in ? (
          <span
            style={styles.badge}
            className="text-[9px] sm:text-[10px] uppercase tracking-wider bg-red-600/40 text-red-200 border border-red-500/40 px-2 py-0.5 rounded-full mt-1 font-black animate-pulse shadow-sm"
          >
            ALL-IN 🔥
          </span>
        ) : player.folded ? (
          <span
            style={styles.badge}
            className={`text-[9px] sm:text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full mt-1 font-bold shadow-sm ${
              player.exposed_cards
                ? "bg-purple-600/30 text-purple-200 border border-purple-500/30"
                : "bg-slate-800/80 text-slate-400 border border-white/5"
            }`}
          >
            {player.exposed_cards ? "SHOWED" : "FOLD"}
          </span>
        ) : player.acted ? (
          <span
            style={styles.badge}
            className="text-[9px] sm:text-[10px] uppercase tracking-wider bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full mt-1 font-bold shadow-sm"
          >
            ✓ Acted
          </span>
        ) : null}

        {isPlayerActive && effectiveTimeLeft > 0 && (
          <div className="w-full bg-slate-950/80 h-1.5 rounded-full mt-1.5 overflow-hidden border border-white/10 shadow-inner relative">
            <div
              className={`h-full transition-all duration-300 ease-linear rounded-full ${
                effectiveTimeLeft <= 4
                  ? "bg-gradient-to-r from-red-600 to-rose-500 animate-pulse"
                  : effectiveTimeLeft <= 8
                    ? "bg-gradient-to-r from-amber-500 to-yellow-400"
                    : "bg-gradient-to-r from-purple-500 to-indigo-400"
              }`}
              style={{ width: `${timerPercentage}%` }}
            />
          </div>
        )}
      </div>

      <div className={cfg.cards}>
        {hasHoleCards ? (
          player.hole!.map((card, cardIdx) => {
            const isHighlighted = winningCards?.includes(card);
            const isDimmed = winningCards && winningCards.length > 0 && !winningCards.includes(card);
            const delayMs = dealDelayStart + cardIdx * activePlayerCount * 140;
            return (
              <Card
                key={cardIdx}
                cardStr={card}
                className="w-11 h-[60px] sm:w-[46px] sm:h-[66px]"
                highlighted={isHighlighted}
                dimmed={isDimmed}
                delayMs={delayMs}
                scale={scale}
              />
            );
          })
        ) : !player.folded && phase !== "Waiting" ? (
          <>
            <Card
              faceDown
              className="w-11 h-[60px] sm:w-[46px] sm:h-[66px]"
              dimmed={winningCards && winningCards.length > 0}
              delayMs={dealDelayStart}
              scale={scale}
            />
            <Card
              faceDown
              className="w-11 h-[60px] sm:w-[46px] sm:h-[66px]"
              dimmed={winningCards && winningCards.length > 0}
              delayMs={dealDelayStart + activePlayerCount * 140}
              scale={scale}
            />
          </>
        ) : null}
      </div>

      {player.current_hand && (
        <div
          style={styles.handRankLabel}
          className={`${cfg.handRank} bg-gradient-to-r from-purple-900/90 to-indigo-900/90 border border-purple-400/50 text-purple-100 px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black shadow-xl uppercase tracking-wider animate-fade-in text-center max-w-none leading-tight flex items-center justify-center gap-1.5 backdrop-blur-sm`}
        >
          <span>⭐️</span>
          <span>{player.current_hand}</span>
        </div>
      )}

      {player.bet > 0 && (
        <div
          style={styles.betLabel}
          className={`${cfg.bet} bg-gradient-to-r from-amber-500/25 to-yellow-600/25 border border-amber-400/40 text-amber-200 font-black text-xs px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-2xl backdrop-blur-md animate-bet-pop`}
        >
          <span className="text-amber-400 text-xs">🪙</span>
          <span className="font-mono">{player.bet.toLocaleString()}</span>
        </div>
      )}
    </div>
  );
};

const PlayerBox = memo(PlayerBoxComponent);

export default PlayerBox;

