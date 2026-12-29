import { memo, useMemo, useRef, useState, useEffect } from "react";
import { GameStateResponse, PlayerStatus } from "../types";
import Card from "./Card";
import PlayerBox from "./PlayerBox";
import { IconPlus } from "./Icons";
import { useFlyingChips } from "../hooks/useFlyingChips";
import { clampMaxPlayers, getVisualSeatIndex } from "../utils/seatLayout";
import { DisplayUnit, formatAmount } from "../utils/formatChips";

const EmptyCardSlot = memo(function EmptyCardSlot({ scale = 1 }: { scale?: number }) {
  const width = Math.max(34, 54 * scale) / scale;
  const height = Math.max(48, 76 * scale) / scale;
  return (
    <div
      style={{ width: `${width}px`, height: `${height}px` }}
      className="border border-dashed border-rim-dashed bg-transparent rounded-[7px] sm:rounded-[9px] flex items-center justify-center"
    />
  );
});

const PLAYER_POSITIONS = [
  "-translate-x-1/2",
  "",
  "-translate-y-1/2",
  "",
  "-translate-x-1/2",
  "",
  "-translate-y-1/2",
  "",
];

const getSeatStyle = (index: number, scale: number): React.CSSProperties => {
  const isMobile = scale < 1;
  const factor = isMobile ? 1 - scale : 0;
  const effScale = isMobile ? scale : 1;

  const edgeOffsetVertical = -(68 + 20 * factor) / effScale;
  const sideSeatOffset = -(110 + 20 * factor) / effScale;

  const cornerY = -(58 + 20 * factor) / effScale;
  const cornerX = -(10 + 25 * factor) / effScale;

  const clampedSideEdge = isMobile ? Math.max(-80, sideSeatOffset) : sideSeatOffset;
  const clampedCornerX = isMobile ? Math.max(-45, cornerX) : cornerX;

  switch (index) {
    case 0:
      return { bottom: `${edgeOffsetVertical}px`, left: "50%" };
    case 1:
      return { bottom: `${cornerY}px`, left: `${clampedCornerX}px` };
    case 2:
      return { top: "50%", left: `${clampedSideEdge}px` };
    case 3:
      return { top: `${cornerY}px`, left: `${clampedCornerX}px` };
    case 4:
      return { top: `${edgeOffsetVertical}px`, left: "50%" };
    case 5:
      return { top: `${cornerY}px`, right: `${clampedCornerX}px` };
    case 6:
      return { top: "50%", right: `${clampedSideEdge}px` };
    case 7:
      return { bottom: `${cornerY}px`, right: `${clampedCornerX}px` };
    default:
      return {};
  }
};

interface PokerTableProps {
  gameState: GameStateResponse;
  playerId: string;
  onJoin: (seat: number) => void;
  winningCards: string[];
  isShowdown: boolean;
  isCreator: boolean;
  onKick: (uuid: string) => void;
  onRabbitHunt?: () => void;
  displayUnit?: DisplayUnit;
  onToggleDisplayUnit?: () => void;
}

export default function PokerTable({
  gameState,
  playerId,
  onJoin,
  winningCards,
  isShowdown,
  isCreator,
  onKick,
  onRabbitHunt,
  displayUnit = "chips",
  onToggleDisplayUnit,
}: PokerTableProps) {
  const { flyingChips, removeChip } = useFlyingChips(gameState, playerId);

  const [scale, setScale] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => {
      if (!containerRef.current) return;
      const parentWidth = containerRef.current.clientWidth;
      const targetWidth = 840;
      if (parentWidth > 0) {
        setScale(Math.min(1.16, parentWidth / targetWidth));
      }
    };

    handleResize();
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      const observer = new ResizeObserver(handleResize);
      observer.observe(containerRef.current);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const wrapperHeight = 520;

  const maxPlayers = clampMaxPlayers(gameState.max_players);
  const hero = useMemo(() => (gameState.players ?? []).find((p) => p.id === playerId), [gameState.players, playerId]);
  const heroSeat = hero ? hero.seat : 0;

  const playersBySeat = useMemo(() => {
    const map = new Map<number, PlayerStatus>();
    (gameState.players ?? []).forEach((p) => map.set(p.seat, p));
    return map;
  }, [gameState.players]);

  const activePlayers = useMemo(() => {
    return (gameState.players ?? [])
      .filter((p) => !p.sitting_out && !p.folded && p.chips >= 0)
      .sort((a, b) => a.seat - b.seat);
  }, [gameState.players]);

  const extraHeight = scale >= 1 ? 20 : Math.round((1 - scale) * 270);
  const mobileScale = scale < 1 ? scale : 1;

  return (
    <div
      ref={containerRef}
      className="w-full max-w-[980px] flex items-center justify-center my-1.5 sm:my-2 relative"
      style={{ height: `${(wrapperHeight + extraHeight) * scale}px` }}
    >
      <div
        className="select-none"
        style={{
          transform: `translateX(-50%) scale(${scale})`,
          transformOrigin: "top center",
          position: "absolute",
          top: 0,
          left: "50%",
          width: "840px",
          height: "520px",
        }}
      >
        <div
          className="w-[768px] h-[384px] poker-felt rounded-full absolute flex items-center justify-center"
          style={{
            top: "68px",
            left: "36px",
          }}
        >
          <div className="absolute inset-[18px] rounded-full pointer-events-none poker-felt-ring" />

          <div className="flex flex-col items-center gap-2 z-0">
            <div className="flex flex-col items-center gap-0.5">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                POT
              </span>
              <span
                key={gameState.pot}
                className="font-mono font-semibold text-[#E8ECEF] text-[26px] leading-none tabular-nums whitespace-nowrap animate-pot-pop"
              >
                {formatAmount(gameState.pot, gameState.big_blind, displayUnit)}
              </span>
              {gameState.sub_pots && gameState.sub_pots.length > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
                  {gameState.sub_pots.map((sp, idx) => (
                    <span
                      key={idx}
                      className="font-mono text-[10px] text-ink-muted bg-surface/85 border border-rim px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap"
                    >
                      {idx === 0 ? "Main" : `Side ${idx}`}: {formatAmount(sp.amount, gameState.big_blind, displayUnit)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center gap-1.5 min-h-[82px]">
              {(gameState.second_board ?? []).length > 0 ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[9px] uppercase tracking-wider text-ink-dim w-10 text-right">
                      Run 1
                    </span>
                    <div className="flex items-center gap-1.5">
                      {gameState.board.map((card, i) => (
                        <Card
                          key={`b1-${i}`}
                          cardStr={card}
                          className="w-[42px] h-[58px] sm:w-[46px] sm:h-[64px]"
                          delayMs={i * 100}
                          scale={mobileScale}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[9px] uppercase tracking-wider text-accent w-10 text-right">
                      Run 2
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(gameState.second_board ?? []).map((card, i) => (
                        <Card
                          key={`b2-${i}`}
                          cardStr={card}
                          className="w-[42px] h-[58px] sm:w-[46px] sm:h-[64px]"
                          delayMs={i * 100}
                          scale={mobileScale}
                        />
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-center gap-2.5">
                  {gameState.board && gameState.board.length > 0 ? (
                    <>
                      {gameState.board.map((card, i) => {
                        const isHighlighted = isShowdown && winningCards.includes(card);
                        const isDimmed = isShowdown && !winningCards.includes(card);
                        return (
                          <Card
                            key={i}
                            cardStr={card}
                            highlighted={isHighlighted}
                            dimmed={isDimmed}
                            delayMs={i * 150}
                            scale={mobileScale}
                          />
                        );
                      })}
                      {(gameState.rabbit_board ?? []).map((card, i) => (
                        <div key={`rabbit-${i}`} className="relative opacity-75">
                          <Card
                            cardStr={card}
                            className="w-[50px] h-[72px] sm:w-[58px] sm:h-[82px] ring-1 ring-accent/45 border-dashed"
                            delayMs={i * 150}
                            scale={mobileScale}
                          />
                        </div>
                      ))}
                      {Array.from({
                        length: Math.max(0, 5 - gameState.board.length - (gameState.rabbit_board?.length ?? 0)),
                      }).map((_, i) => (
                        <EmptyCardSlot key={i} scale={mobileScale} />
                      ))}
                    </>
                  ) : (gameState.rabbit_board ?? []).length > 0 ? (
                    <>
                      {(gameState.rabbit_board ?? []).map((card, i) => (
                        <div key={`rabbit-${i}`} className="relative opacity-75">
                          <Card
                            cardStr={card}
                            className="w-[50px] h-[72px] sm:w-[58px] sm:h-[82px] ring-1 ring-accent/45 border-dashed"
                            delayMs={i * 150}
                            scale={mobileScale}
                          />
                        </div>
                      ))}
                      {Array.from({ length: Math.max(0, 5 - (gameState.rabbit_board?.length ?? 0)) }).map((_, i) => (
                        <EmptyCardSlot key={i} scale={mobileScale} />
                      ))}
                    </>
                  ) : (
                    Array.from({ length: 5 }).map((_, i) => (
                      <EmptyCardSlot key={i} scale={mobileScale} />
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted font-medium">
                {(gameState.second_board ?? []).length > 0
                  ? "RUN IT TWICE"
                  : (gameState.rabbit_board ?? []).length > 0
                    ? "RABBIT HUNT"
                    : gameState.phase.toUpperCase()}
              </span>
              {gameState.phase === "Waiting" && gameState.can_rabbit_hunt && hero && onRabbitHunt && (
                <button
                  type="button"
                  onClick={onRabbitHunt}
                  className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface/90 hover:bg-elevated border border-accent/40 text-accent transition-colors"
                >
                  Rabbit Hunt
                </button>
              )}
            </div>
          </div>

          {Array.from({ length: maxPlayers }).map((_, seatIdx) => {
            const player = playersBySeat.get(seatIdx);
            const positionIndex = getVisualSeatIndex(seatIdx, heroSeat, maxPlayers, Boolean(hero));
            const positionClass = PLAYER_POSITIONS[positionIndex];

            const activeIdx = player ? activePlayers.findIndex((p) => p.id === player.id) : -1;
            const dealDelayStart = activeIdx !== -1 ? activeIdx * 150 : 0;

            const isDealer = player ? gameState.players?.[gameState.dealer_idx]?.id === player.id : false;
            const isSmallBlind = player ? !!player.is_small_blind : false;
            const isBigBlind = player ? !!player.is_big_blind : false;
            const isWinner = player ? gameState.last_winners?.some((w) => w.player_id === player.id) : false;

            if (!player && hero) {
              return null;
            }

            const seatStyle = getSeatStyle(positionIndex, scale);

            return (
              <div
                key={`seat-${seatIdx}`}
                style={seatStyle}
                className={`absolute flex flex-col items-center z-10 ${positionClass}`}
              >
                {player ? (
                  <PlayerBox
                    player={player}
                    isPlayerActive={
                      (gameState.active_player_id
                        ? gameState.active_player_id === player.id
                        : gameState.players?.[gameState.active_idx]?.id === player.id) &&
                      gameState.phase !== "Waiting"
                    }
                    isDealer={isDealer}
                    isSmallBlind={gameState.phase !== "Waiting" && isSmallBlind}
                    isBigBlind={gameState.phase !== "Waiting" && isBigBlind}
                    phase={gameState.phase}
                    actionDeadline={gameState.action_deadline}
                    winningCards={winningCards}
                    dealDelayStart={dealDelayStart}
                    activePlayerCount={activePlayers.length}
                    positionIndex={positionIndex}
                    scale={mobileScale}
                    isCreator={isCreator}
                    onKick={onKick}
                    currentUserId={playerId}
                    isWinner={isWinner}
                    bigBlind={gameState.big_blind}
                    displayUnit={displayUnit}
                    onToggleDisplayUnit={onToggleDisplayUnit}
                  />
                ) : (
                  <div
                    style={mobileScale !== 1 ? {
                      width: `${Math.max(66, 112 * mobileScale) / mobileScale}px`,
                      height: `${Math.max(75, 110 * mobileScale) / mobileScale}px`,
                    } : undefined}
                    className="w-28 sm:w-32 h-[110px] flex items-center justify-center select-none"
                  >
                    <button
                      type="button"
                      onClick={() => onJoin(seatIdx)}
                      style={mobileScale !== 1 ? {
                        width: `${Math.max(62, 100 * mobileScale) / mobileScale}px`,
                        padding: `${Math.max(6, 10 * mobileScale) / mobileScale}px`,
                        borderRadius: `${Math.max(8, 12 * mobileScale) / mobileScale}px`,
                      } : undefined}
                      className="w-24 sm:w-28 rounded-xl border border-dashed border-rim-dashed hover:border-accent bg-surface/85 hover:bg-elevated p-2.5 flex flex-col items-center justify-center text-center transition-all duration-150 group cursor-pointer active:scale-95"
                    >
                      <div className="w-5 h-5 rounded-full border border-rim-strong group-hover:border-accent text-ink-muted group-hover:text-accent flex items-center justify-center mb-1 transition-colors">
                        <IconPlus className="w-3 h-3" />
                      </div>
                      <span
                        style={mobileScale !== 1 ? {
                          fontSize: `${Math.max(7.5, 9.5 * mobileScale) / mobileScale}px`,
                        } : undefined}
                        className="font-mono text-[10px] text-ink-muted uppercase tracking-wider leading-tight"
                      >
                        Seat {seatIdx + 1}
                      </span>
                      <span
                        style={mobileScale !== 1 ? {
                          fontSize: `${Math.max(7.5, 9.5 * mobileScale) / mobileScale}px`,
                        } : undefined}
                        className="text-[11px] text-ink group-hover:text-accent font-medium mt-0.5 transition-colors"
                      >
                        Sit here
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {flyingChips.map((chip) => (
            <div
              key={chip.id}
              className="absolute w-3.5 h-3.5 bg-surface rounded-full border-2 border-dashed border-accent shadow-md select-none pointer-events-none z-50 animate-chip-fly"
              style={{
                "--start-x": `${chip.startX}%`,
                "--start-y": `${chip.startY}%`,
                "--end-x": `${chip.endX}%`,
                "--end-y": `${chip.endY}%`,
                animationDelay: `${chip.delay}ms`,
              } as React.CSSProperties}
              onAnimationEnd={() => {
                removeChip(chip.id);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
