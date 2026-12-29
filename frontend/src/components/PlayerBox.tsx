import { useEffect, useState, memo, useMemo } from "react";
import { PlayerStatus } from "../types";
import Card from "./Card";
import { IconX } from "./Icons";
import { getPlayerColor } from "../utils/playerColors";
import { DisplayUnit, formatAmount } from "../utils/formatChips";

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
  bigBlind?: number;
  displayUnit?: DisplayUnit;
  onToggleDisplayUnit?: () => void;
}

const scalePx = (base: number, min: number, scale: number): string | undefined => {
  if (scale === 1) return undefined;
  return `${Math.max(min, base * scale) / scale}px`;
};

const getLayoutConfig = (positionIndex: number) => {
  switch (positionIndex) {
    case 0:
      return {
        cards: "absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-[calc(100%+86px)] left-1/2 -translate-x-1/2 z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-14 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-top",
      };
    case 1:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-14 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-top",
      };
    case 2:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-1/2 -translate-y-1/2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-12 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-bottom",
      };
    case 3:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] left-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-2 left-[calc(100%+12px)] z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-12 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-bottom",
      };
    case 4:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 z-30 whitespace-nowrap text-center",
        bet: "absolute top-[calc(100%+88px)] left-1/2 -translate-x-1/2 z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-12 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-bottom",
      };
    case 5:
      return {
        cards: "absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute bottom-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute top-full mt-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-12 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-bottom",
      };
    case 6:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute top-1/2 -translate-y-1/2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -top-12 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-bottom",
      };
    case 7:
    default:
      return {
        cards: "absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 flex space-x-1 z-20",
        handRank: "absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap text-center",
        bet: "absolute bottom-2 right-[calc(100%+12px)] z-30",
        tooltip: "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-30",
        reaction: "absolute -bottom-14 left-1/2 -translate-x-1/2 bg-surface border border-rim-strong rounded-xl px-3 py-1 text-base shadow-xl z-30 reaction-bubble-top",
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
  bigBlind = 0,
  displayUnit = "chips",
  onToggleDisplayUnit,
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
  const isHeroBottom = player.id === currentUserId && positionIndex === 0;

  const styles = useMemo(() => {
    if (scale >= 1) return {};

    const dSize = scalePx(22, 16, scale);
    const dOffset = scalePx(-8, -8, scale);
    const kOffset = scalePx(-6, -6, scale);

    return {
      box: {
        width: isHeroBottom ? undefined : scalePx(132, 88, scale),
        minWidth: isHeroBottom ? scalePx(140, 96, scale) : undefined,
        minHeight: isHeroBottom ? scalePx(38, 28, scale) : scalePx(58, 44, scale),
      },
      name: {
        fontSize: scalePx(13, 9.5, scale),
      },
      chips: {
        fontSize: scalePx(12, 8.5, scale),
      },
      badge: {
        fontSize: scalePx(9, 7, scale),
        paddingLeft: scalePx(6, 3, scale),
        paddingRight: scalePx(6, 3, scale),
        paddingTop: scalePx(1, 1, scale),
        paddingBottom: scalePx(1, 1, scale),
        marginTop: scalePx(3, 2, scale),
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
        fontSize: scalePx(9, 7.5, scale),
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
        fontSize: scalePx(11, 9, scale),
        paddingLeft: scalePx(10, 6, scale),
        paddingRight: scalePx(10, 6, scale),
        paddingTop: scalePx(3, 2, scale),
        paddingBottom: scalePx(3, 2, scale),
      },
      handRankLabel: {
        fontSize: scalePx(9.5, 8.5, scale),
        paddingLeft: scalePx(10, 6, scale),
        paddingRight: scalePx(10, 6, scale),
        paddingTop: scalePx(3, 2, scale),
        paddingBottom: scalePx(3, 2, scale),
      },
    };
  }, [scale, isHeroBottom]);

  const hasHoleCards = player.hole && player.hole.length > 0;

  const containerStateClass = isWinner
    ? "bg-surface border border-amber-400 winner-glow text-ink"
    : isPlayerActive
      ? "bg-surface border border-accent active-turn-glow text-ink"
      : player.sitting_out
        ? "bg-surface/60 border border-rim/60 opacity-45 text-ink-muted"
        : player.folded
          ? "bg-surface/75 border border-rim/60 opacity-55 text-ink-muted"
          : "bg-surface border border-rim hover:border-rim-strong text-ink";

  const statusBadge = player.sitting_out
    ? { label: "SIT OUT", cls: "bg-amber-500/10 text-amber-400 border-amber-500/30" }
    : player.all_in
      ? { label: "ALL-IN", cls: "bg-rose-500/15 text-rose-400 border-rose-500/35" }
      : player.folded
        ? player.exposed_cards
          ? { label: "SHOWED", cls: "bg-accent/10 text-accent border-accent/30" }
          : { label: "FOLD", cls: "bg-elevated text-ink-dim border-rim" }
        : player.acted
          ? { label: "ACTED", cls: "bg-accent/10 text-accent border-accent/25" }
          : null;

  return (
    <div className="flex flex-col items-center group relative select-none">
      <div
        className={`${cfg.tooltip} ${
          showStatsMobile ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
        } bg-surface border border-rim-strong rounded-xl p-3.5 shadow-2xl z-40 text-xs text-ink w-52 transition-opacity duration-150 flex flex-col space-y-2`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-rim pb-1.5">
          <span className="font-mono text-ink-muted uppercase tracking-wider text-[10px]">
            Session Stats
          </span>
          <span className="text-[10px] text-accent font-mono">Seat #{player.seat + 1}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-ink-muted">Hands</span>
          <span className="font-mono text-ink tabular-nums">{player.hands_played}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-ink-muted">VPIP</span>
          <span className="font-mono text-accent tabular-nums">
            {player.hands_played > 0
              ? `${Math.round((player.hands_vpip / player.hands_played) * 100)}%`
              : "0%"}
          </span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-ink-muted">Max Pot</span>
          <span className="text-ink font-mono tabular-nums">
            {formatAmount(player.biggest_pot_won, bigBlind, displayUnit)}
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
        className={`${
          isHeroBottom
            ? "min-w-[148px] rounded-full py-1.5 px-4 flex flex-col items-center justify-center"
            : "w-32 sm:w-[134px] rounded-xl py-2 px-3 flex flex-col items-center justify-center"
        } transition-all duration-200 shadow-lg relative cursor-pointer ${containerStateClass}`}
      >
        {isCreator && player.id !== currentUserId && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onKick?.(player.id);
            }}
            style={styles.kickBtn}
            className="absolute -bottom-1.5 -right-1.5 w-5 h-5 rounded-full bg-surface hover:bg-rose-600 text-ink-muted hover:text-white flex items-center justify-center shadow border border-rim-strong hover:border-rose-400 transition-colors z-30"
            title="Kick Player"
          >
            <IconX className="w-2.5 h-2.5" />
          </button>
        )}

        {isDealer && (
          <div
            className={`absolute z-30 ${
              isHeroBottom ? "top-1/2 -translate-y-1/2 -right-3" : "-top-2 -right-2"
            }`}
          >
            <div
              style={styles.dealerBtn}
              className="w-[22px] h-[22px] bg-[#F4F5F2] text-[#0B0D0F] font-mono text-[10px] font-bold flex items-center justify-center rounded-full border border-black/25 shadow-md animate-bet-pop"
              title="Dealer"
            >
              D
            </div>
          </div>
        )}

        {isSmallBlind && (
          <div
            className={`absolute z-30 ${
              isHeroBottom ? "top-1/2 -translate-y-1/2 -left-3" : "-top-2 -left-2"
            }`}
          >
            <div
              style={styles.blindBtn}
              className="w-[22px] h-[22px] bg-surface text-sky-400 font-mono text-[9px] font-semibold flex items-center justify-center rounded-full border border-sky-400/50 shadow-md animate-bet-pop"
              title="Small Blind"
            >
              SB
            </div>
          </div>
        )}

        {isBigBlind && (
          <div
            className={`absolute z-30 ${
              isHeroBottom ? "top-1/2 -translate-y-1/2 -left-3" : "-top-2 -left-2"
            }`}
          >
            <div
              style={styles.blindBtn}
              className="w-[22px] h-[22px] bg-surface text-rose-400 font-mono text-[9px] font-semibold flex items-center justify-center rounded-full border border-rose-400/50 shadow-md animate-bet-pop"
              title="Big Blind"
            >
              BB
            </div>
          </div>
        )}

        {isHeroBottom ? (
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <span
              style={styles.name}
              className="text-xs sm:text-[13px] font-medium text-ink truncate max-w-[100px]"
              title={player.name}
            >
              {player.name}
            </span>
            <span
              style={styles.chips}
              onClick={(e) => {
                if (onToggleDisplayUnit) {
                  e.stopPropagation();
                  onToggleDisplayUnit();
                }
              }}
              title="Toggle Chips / BB"
              className="font-mono text-xs sm:text-[13px] font-semibold text-accent tabular-nums cursor-pointer hover:underline"
            >
              {formatAmount(player.chips, bigBlind, displayUnit)}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5 max-w-full">
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${color.dot}`} />
              <span
                style={styles.name}
                className="text-xs sm:text-[13px] font-medium truncate leading-tight"
                title={player.name}
              >
                {player.name}
              </span>
            </div>

            <div
              style={styles.chips}
              className="font-mono text-[11px] sm:text-xs font-medium mt-0.5 text-ink-muted tabular-nums whitespace-nowrap"
            >
              {formatAmount(player.chips, bigBlind, displayUnit)}
            </div>
          </>
        )}

        {statusBadge && (
          <span
            style={styles.badge}
            className={`font-mono text-[9px] uppercase tracking-wider border px-1.5 py-0.5 rounded mt-1 font-medium leading-none ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
        )}

        {isPlayerActive && effectiveTimeLeft > 0 && (
          <div
            className={`${
              isHeroBottom ? "w-24 rounded-full" : "w-full rounded-full"
            } bg-elevated h-[2px] mt-1.5 overflow-hidden`}
          >
            <div
              className={`h-full transition-all duration-300 ease-linear ${
                effectiveTimeLeft <= 4
                  ? "bg-rose-500"
                  : effectiveTimeLeft <= 8
                    ? "bg-amber-400"
                    : "bg-accent"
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
                className={isHeroBottom ? "w-12 h-[66px] sm:w-[52px] sm:h-[72px]" : "w-11 h-[60px] sm:w-[46px] sm:h-[66px]"}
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
        <div className={cfg.handRank}>
          <div
            style={styles.handRankLabel}
            className={`bg-surface/95 border ${
              isHeroBottom ? "border-accent/40 text-accent" : "border-rim-strong text-ink-muted"
            } px-2.5 py-0.5 rounded-full font-mono text-[10px] font-medium shadow-md uppercase tracking-wider animate-fade-in`}
          >
            {player.current_hand}
          </div>
        </div>
      )}

      {player.bet > 0 && (
        <div className={cfg.bet}>
          <div
            style={styles.betLabel}
            className="bg-surface/95 border border-rim-strong text-ink font-mono font-medium text-xs px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-md animate-bet-pop tabular-nums whitespace-nowrap"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
            <span>{formatAmount(player.bet, bigBlind, displayUnit)}</span>
          </div>
        </div>
      )}
    </div>
  );
};

const PlayerBox = memo(PlayerBoxComponent);

export default PlayerBox;
