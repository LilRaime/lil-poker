import { memo } from "react";

const parseCard = (cardStr: string) => {
  if (!cardStr) return null;
  const rank = cardStr.slice(0, -1);
  const suit = cardStr.slice(-1);
  const isRed = suit === "♥" || suit === "♦";
  return { rank, suit, isRed };
};

const SUIT_PATHS: Record<string, string> = {
  "♠": "M12 2C9.2 6.1 4 9.7 4 14.2C4 16.9 6.1 19 8.7 19C10.1 19 11.2 18.4 11.9 17.5C11.7 19.2 11 20.6 9.5 22H14.5C13 20.6 12.3 19.2 12.1 17.5C12.8 18.4 13.9 19 15.3 19C17.9 19 20 16.9 20 14.2C20 9.7 14.8 6.1 12 2Z",
  "♥": "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  "♦": "M12 2L20 12L12 22L4 12L12 2Z",
  "♣": "M12 2.5C9.9 2.5 8.2 4.2 8.2 6.3C8.2 7.5 8.7 8.5 9.5 9.2C8.9 9 8.3 8.8 7.6 8.8C5.3 8.8 3.5 10.6 3.5 12.9C3.5 15.2 5.3 17 7.6 17C9.1 17 10.4 16.2 11.1 15C10.9 17.5 10.1 19.6 8.8 21.5H15.2C13.9 19.6 13.1 17.5 12.9 15C13.6 16.2 14.9 17 16.4 17C18.7 17 20.5 15.2 20.5 12.9C20.5 10.6 18.7 8.8 16.4 8.8C15.7 8.8 15.1 9 14.5 9.2C15.3 8.5 15.8 7.5 15.8 6.3C15.8 4.2 14.1 2.5 12 2.5Z",
};

function SuitIcon({
  suit,
  className,
  style,
}: {
  suit: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const path = SUIT_PATHS[suit];
  if (!path) return null;

  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={style} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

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
  const isMini = Boolean(className?.includes("w-8"));
  const isSmall = className
    ? isMini ||
      className.includes("w-10") ||
      className.includes("w-11") ||
      className.includes("w-12") ||
      className.includes("w-[42px]") ||
      className.includes("w-[46px]") ||
      className.includes("w-[48px]") ||
      className.includes("w-[52px]")
    : false;

  const sizeClasses = className || "w-[50px] h-[72px] sm:w-[58px] sm:h-[82px]";

  const highlightClass = highlighted
    ? "ring-2 ring-amber-400 border-amber-400 shadow-[0_0_20px_rgba(245,166,35,0.45)] -translate-y-1 z-20 transition-all duration-200"
    : "";
  const dimmedClass = dimmed ? "opacity-35 saturate-50 transition-opacity duration-200" : "";
  const hoverClass =
    !dimmed && !highlighted
      ? "transition-transform duration-200 ease-out hover:-translate-y-0.5 cursor-pointer"
      : "";

  let styleWidth: number | undefined;
  let styleHeight: number | undefined;
  let styleRankSize: number | undefined;
  let styleSuitSize: number | undefined;

  if (scale !== undefined && scale < 0.85) {
    const baseWidth = isSmall ? 44 : 56;
    const baseHeight = isSmall ? 62 : 78;
    const minWidth = isSmall ? 36 : 46;
    const minHeight = isSmall ? 50 : 64;

    styleWidth = Math.max(minWidth, baseWidth * scale) / scale;
    styleHeight = Math.max(minHeight, baseHeight * scale) / scale;

    styleRankSize = Math.max(isSmall ? 16 : 20, (isSmall ? 21 : 26) * scale) / scale;
    styleSuitSize = Math.max(isSmall ? 13 : 16, (isSmall ? 16 : 20) * scale) / scale;
  }

  const roundedClass = isSmall ? "rounded-[7px]" : "rounded-[8px]";

  if (faceDown || !cardStr) {
    return (
      <div
        style={{
          animationDelay: `${delayMs}ms`,
          width: styleWidth ? `${styleWidth}px` : undefined,
          height: styleHeight ? `${styleHeight}px` : undefined,
        }}
        className={`${styleWidth ? "" : sizeClasses} card-back-pattern ${roundedClass} relative overflow-hidden animate-deal ${dimmedClass}`}
      >
        <div className={`absolute inset-[3px] border border-white/[0.04] ${roundedClass} pointer-events-none`} />
      </div>
    );
  }

  const card = parseCard(cardStr);
  if (!card) return null;

  const colorClass = card.isRed ? "text-[#F05265]" : "text-[#E8ECEF]";
  const rankSizeClass = isMini
    ? "text-[13px]"
    : isSmall
      ? "text-[19px] sm:text-[21px]"
      : "text-[23px] sm:text-[26px]";
  const suitSizeClass = isMini
    ? "w-3 h-3"
    : isSmall
      ? "w-4 h-4 sm:w-[17px] sm:h-[17px]"
      : "w-[18px] h-[18px] sm:w-[20px] sm:h-[20px]";
  const gapClass = isMini ? "gap-0.5" : isSmall ? "gap-1" : "gap-1.5";

  return (
    <div
      style={{
        animationDelay: `${delayMs}ms`,
        width: styleWidth ? `${styleWidth}px` : undefined,
        height: styleHeight ? `${styleHeight}px` : undefined,
      }}
      className={`${styleWidth ? "" : sizeClasses} bg-gradient-to-b from-[#1B2129] to-[#14191F] border border-[#2B323A] ${roundedClass} shadow-[0_8px_20px_rgba(0,0,0,0.55)] relative select-none overflow-hidden animate-deal flex flex-col items-center justify-center ${highlightClass} ${dimmedClass} ${hoverClass}`}
    >
      <div className={`flex flex-col items-center justify-center leading-none ${gapClass} ${colorClass}`}>
        <span
          style={styleRankSize ? { fontSize: `${styleRankSize}px` } : undefined}
          className={`${rankSizeClass} font-mono font-semibold tracking-tight leading-none`}
        >
          {card.rank}
        </span>
        <SuitIcon
          suit={card.suit}
          className={styleSuitSize ? undefined : suitSizeClass}
          style={styleSuitSize ? { width: `${styleSuitSize}px`, height: `${styleSuitSize}px` } : undefined}
        />
      </div>
    </div>
  );
});

export default Card;
