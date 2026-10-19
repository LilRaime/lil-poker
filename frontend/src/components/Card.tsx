import { memo } from "react";

const parseCard = (cardStr: string) => {
  if (!cardStr) return null;
  const rank = cardStr.slice(0, -1);
  const suit = cardStr.slice(-1);
  const isRed = suit === "♥" || suit === "♦";
  return { rank, suit, isRed };
};

interface CardProps {
  cardStr?: string;
  faceDown?: boolean;
  className?: string;
  highlighted?: boolean;
  dimmed?: boolean;
  delayMs?: number;
  scale?: number;
}

const Card = memo(function Card({
  cardStr,
  faceDown = false,
  className,
  highlighted = false,
  dimmed = false,
  delayMs = 0,
  scale,
}: CardProps) {
  const isSmall = className
    ? className.includes("w-8") || className.includes("w-10") || className.includes("w-11") || className.includes("w-12") || className.includes("w-[42px]") || className.includes("w-[46px]") || className.includes("w-[48px]")
    : false;

  const sizeClasses = className || "w-[50px] h-[72px] sm:w-[58px] sm:h-[82px]";

  const highlightClass = highlighted
    ? "ring-4 ring-amber-400 border-amber-400 scale-105 shadow-2xl shadow-amber-400/60 z-20 transition-all duration-300"
    : "";
  const dimmedClass = dimmed ? "opacity-35 saturate-50 transition-opacity duration-300" : "";
  const hoverClass = !dimmed
    ? "duration-300 ease-out hover:-translate-y-1.5 hover:scale-105 hover:shadow-xl transition-all cursor-pointer"
    : "";

  let styleWidth: number | undefined;
  let styleHeight: number | undefined;
  let styleRankSize: number | undefined;
  let styleSuitSize: number | undefined;

  if (scale !== undefined && scale < 0.85) {
    const isPlayerCard = className?.includes("w-8") || className?.includes("w-10") || className?.includes("w-11") || className?.includes("w-12") || className?.includes("w-[42px]") || className?.includes("w-[46px]") || className?.includes("w-[48px]");
    const baseWidth = isPlayerCard ? 44 : 56;
    const baseHeight = isPlayerCard ? 62 : 78;
    const minWidth = isPlayerCard ? 36 : 46;
    const minHeight = isPlayerCard ? 50 : 64;

    styleWidth = Math.max(minWidth, baseWidth * scale) / scale;
    styleHeight = Math.max(minHeight, baseHeight * scale) / scale;

    styleRankSize = Math.max(isPlayerCard ? 18 : 22, (isPlayerCard ? 24 : 30) * scale) / scale;
    styleSuitSize = Math.max(isPlayerCard ? 15 : 18, (isPlayerCard ? 19 : 24) * scale) / scale;
  }

  const roundedClass = isSmall ? "rounded-[6px] sm:rounded-[7px]" : "rounded-[7px] sm:rounded-[9px]";

  if (faceDown || !cardStr) {
    return (
      <div
        style={{
          animationDelay: `${delayMs}ms`,
          width: styleWidth ? `${styleWidth}px` : undefined,
          height: styleHeight ? `${styleHeight}px` : undefined,
        }}
        className={`${styleWidth ? "" : sizeClasses} card-back-pattern ${roundedClass} flex items-center justify-center relative overflow-hidden animate-deal shadow-md ${dimmedClass}`}
      >
        <div className={`absolute inset-1 border border-amber-500/20 ${roundedClass} opacity-60 flex items-center justify-center`}>
          <span className="text-base sm:text-lg text-amber-400/30 font-bold">
            ♠
          </span>
        </div>
      </div>
    );
  }

  const card = parseCard(cardStr);
  if (!card) return null;

  const colorClass = card.isRed ? "text-[#df4d62]" : "text-[#1e293b]";
  const rankSizeClass = isSmall ? "text-[20px] sm:text-[23px]" : "text-[26px] sm:text-[30px]";
  const suitSizeClass = isSmall ? "text-[16px] sm:text-[19px]" : "text-[21px] sm:text-[24px]";

  return (
    <div
      style={{
        animationDelay: `${delayMs}ms`,
        width: styleWidth ? `${styleWidth}px` : undefined,
        height: styleHeight ? `${styleHeight}px` : undefined,
      }}
      className={`${styleWidth ? "" : sizeClasses} bg-white border border-slate-200/90 ${roundedClass} shadow-md relative select-none overflow-hidden animate-deal flex flex-col items-center justify-center ${highlightClass} ${dimmedClass} ${hoverClass}`}
    >
      <div className={`flex flex-col items-center justify-center leading-none ${colorClass}`}>
        <span
          style={styleRankSize ? { fontSize: `${styleRankSize}px` } : undefined}
          className={`${rankSizeClass} font-black tracking-tight leading-none`}
        >
          {card.rank}
        </span>
        <span
          style={styleSuitSize ? { fontSize: `${styleSuitSize}px` } : undefined}
          className={`${suitSizeClass} leading-none -mt-0.5 sm:-mt-1`}
        >
          {card.suit}
        </span>
      </div>
    </div>
  );
});

export default Card;
