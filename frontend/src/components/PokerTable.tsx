import { memo, useMemo, useRef, useState, useEffect } from "react";
import { GameStateResponse, PlayerStatus } from "../types";
import Card from "./Card";
import PlayerBox from "./PlayerBox";
import { useFlyingChips } from "../hooks/useFlyingChips";

const EmptyCardSlot = memo(function EmptyCardSlot({ scale = 1 }: { scale?: number }) {
  const width = Math.max(34, 54 * scale) / scale;
  const height = Math.max(48, 76 * scale) / scale;
  const fontSize = Math.max(10, 16 * scale) / scale;
  return (
    <div
      style={{ width: `${width}px`, height: `${height}px` }}
      className="border border-white/10 bg-slate-950/20 rounded-[7px] sm:rounded-[9px] flex items-center justify-center shadow-inner relative overflow-hidden"
    >
      <span style={{ fontSize: `${fontSize}px` }} className="text-white/10 font-black select-none">♠</span>
    </div>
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
  const isMobile = scale !== 1;
  const factor = isMobile ? 1 - scale : 0;

  const edgeOffsetVertical = - (68 + 20 * factor) / scale;
  const sideSeatOffset = - (110 + 20 * factor) / scale;

  const cornerY = - (58 + 20 * factor) / scale;
  const cornerX = - (10 + 25 * factor) / scale;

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
}

export default function PokerTable({
  gameState,
  playerId,
  onJoin,
  winningCards,
  isShowdown,
  isCreator,
  onKick,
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
        if (parentWidth < targetWidth) {
          setScale(parentWidth / targetWidth);
        } else {
          setScale(1);
        }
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

  const hero = useMemo(() => gameState.players.find((p) => p.id === playerId), [gameState.players, playerId]);
  const heroSeat = hero ? hero.seat : 0;

  const rotateSeat = (seatIdx: number) => {
    if (!hero) return seatIdx;
    return (seatIdx - heroSeat + 8) % 8;
  };

  const playersBySeat = useMemo(() => {
    const map = new Map<number, PlayerStatus>();
    gameState.players.forEach((p) => map.set(p.seat, p));
    return map;
  }, [gameState.players]);

  const activePlayers = useMemo(() => {
    return gameState.players
      .filter((p) => !p.sitting_out && !p.folded && p.chips >= 0)
      .sort((a, b) => a.seat - b.seat);
  }, [gameState.players]);

  const extraHeight = scale === 1 ? 20 : Math.round((1 - scale) * 270);

  return (
    <div
      ref={containerRef}
      className="w-full max-w-3xl flex items-center justify-center my-1.5 sm:my-2 relative"
      style={{ height: `${(wrapperHeight + extraHeight) * scale}px` }}
    >
      <div
        className="select-none"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          position: "absolute",
          top: 0,
          left: 0,
          width: "840px",
          height: "520px",
        }}
      >
        <div
          className="w-[768px] h-[384px] poker-felt rounded-full absolute p-4 flex items-center justify-center"
          style={{
            top: "68px",
            left: "36px",
          }}
        >
          <div className="absolute inset-2 border-2 border-white/5 rounded-full pointer-events-none opacity-20" />

          <div className="flex flex-col items-center glass-panel-heavy px-5 py-3.5 rounded-2xl shadow-2xl border border-white/10 z-0">
            <div className="flex items-center space-x-2 bg-gradient-to-r from-slate-950/90 via-slate-900/90 to-slate-950/90 border border-amber-500/30 px-5 py-1.5 rounded-full mb-3 shadow-2xl backdrop-blur-md">
              <span className="text-amber-400 text-base drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]">🪙</span>
              <span className="text-[10px] uppercase tracking-widest text-slate-400 font-extrabold">Pot:</span>
              <span key={gameState.pot} className="font-mono font-black text-amber-200 text-base animate-pot-pop drop-shadow-sm">
                {gameState.pot.toLocaleString()}
              </span>
            </div>

            <div className="flex space-x-2 min-h-[82px] items-center justify-center">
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
                        scale={scale}
                      />
                    );
                  })}
                  {Array.from({ length: 5 - gameState.board.length }).map((_, i) => (
                    <EmptyCardSlot key={i} scale={scale} />
                  ))}
                </>
              ) : (
                Array.from({ length: 5 }).map((_, i) => (
                  <EmptyCardSlot key={i} scale={scale} />
                ))
              )}
            </div>
          </div>

          {Array.from({ length: 8 }).map((_, seatIdx) => {
            const player = playersBySeat.get(seatIdx);
            const positionIndex = rotateSeat(seatIdx);
            const positionClass = PLAYER_POSITIONS[positionIndex];

            const activeIdx = player ? activePlayers.findIndex((p) => p.id === player.id) : -1;
            const dealDelayStart = activeIdx !== -1 ? activeIdx * 150 : 0;

            const isDealer = player ? gameState.players[gameState.dealer_idx]?.id === player.id : false;
            const isSmallBlind = player ? !!player.is_small_blind : false;
            const isBigBlind = player ? !!player.is_big_blind : false;
            const isWinner = player ? gameState.last_winners?.some((w) => w.player_id === player.id) : false;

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
                        : gameState.players[gameState.active_idx]?.id === player.id) &&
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
                    scale={scale}
                    isCreator={isCreator}
                    onKick={onKick}
                    currentUserId={playerId}
                    isWinner={isWinner}
                  />
                ) : (
                  <div
                    style={scale !== 1 ? {
                      width: `${(Math.max(66, 112 * scale) / scale)}px`,
                      height: `${(Math.max(75, 125 * scale) / scale)}px`,
                    } : undefined}
                    className="w-28 sm:w-32 h-[125px] flex items-center justify-center select-none"
                  >
                    {!hero ? (
                      <div
                        onClick={() => onJoin(seatIdx)}
                        style={scale !== 1 ? {
                          width: `${(Math.max(62, 96 * scale) / scale)}px`,
                          padding: `${(Math.max(6, 10 * scale) / scale)}px`,
                          borderRadius: `${(Math.max(8, 16 * scale) / scale)}px`,
                        } : undefined}
                        className="w-24 sm:w-28 rounded-2xl border border-dashed border-white/20 hover:border-purple-400 bg-slate-950/40 hover:bg-slate-900/70 p-2.5 flex flex-col items-center justify-center text-center backdrop-blur-md transition-all duration-300 group shadow-lg hover:shadow-[0_0_20px_rgba(168,85,247,0.25)] cursor-pointer active:scale-95"
                      >
                        <div className="w-6 h-6 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-300 group-hover:scale-110 flex items-center justify-center font-black text-xs mb-1 transition-transform">
                          +
                        </div>
                        <span
                          style={scale !== 1 ? {
                            fontSize: `${Math.max(7.5, 9.5 * scale) / scale}px`,
                          } : undefined}
                          className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider leading-tight"
                        >
                          Seat {seatIdx + 1}
                        </span>
                        <span
                          style={scale !== 1 ? {
                            fontSize: `${Math.max(7.5, 9 * scale) / scale}px`,
                          } : undefined}
                          className="text-[10px] text-purple-300 font-black uppercase tracking-wider group-hover:text-purple-200 mt-0.5"
                        >
                          Sit Here
                        </span>
                      </div>
                    ) : (
                      <div
                        style={scale !== 1 ? {
                          width: `${(Math.max(60, 92 * scale) / scale)}px`,
                          padding: `${(Math.max(4, 8 * scale) / scale)}px`,
                          borderRadius: `${(Math.max(6, 16 * scale) / scale)}px`,
                        } : undefined}
                        className="w-24 sm:w-28 rounded-2xl border border-white/5 bg-slate-950/20 opacity-35 hover:opacity-60 p-2 flex flex-col items-center justify-center text-center backdrop-blur-sm transition-opacity"
                      >
                        <span
                          style={scale !== 1 ? {
                            fontSize: `${Math.max(7.5, 9.5 * scale) / scale}px`,
                          } : undefined}
                          className="text-[10px] text-slate-500 font-bold uppercase tracking-wider"
                        >
                          Seat {seatIdx + 1}
                        </span>
                        <span
                          style={scale !== 1 ? {
                            fontSize: `${Math.max(7, 8.5 * scale) / scale}px`,
                          } : undefined}
                          className="text-[9px] text-slate-600 font-semibold uppercase tracking-wider"
                        >
                          Empty
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {flyingChips.map((chip) => (
            <div
              key={chip.id}
              className="absolute w-4 h-4 bg-amber-500 rounded-full border border-amber-600 shadow-md flex items-center justify-center font-bold text-[8px] text-amber-950 select-none pointer-events-none z-50 animate-chip-fly"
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
            >
              🪙
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
