import { PlayerStatus } from "../types";

interface SitOutBannerProps {
  hero: PlayerStatus;
  onSitIn: () => void;
  onRebuyAndSitIn: () => void;
}

export default function SitOutBanner({ hero, onSitIn, onRebuyAndSitIn }: SitOutBannerProps) {
  const isOutOfChips = hero.chips === 0;

  return (
    <div className="mb-3 w-full max-w-3xl bg-surface px-4 sm:px-5 py-3.5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border border-amber-500/35 shadow-lg animate-fade-in">
      <div className="text-left">
        <h3 className="text-sm font-semibold text-amber-400">
          {isOutOfChips ? "Out of chips" : "Sitting out"}
        </h3>
        <p className="text-xs text-ink-muted mt-0.5">
          {isOutOfChips
            ? "Claim a rebuy to replenish your stack and sit back in."
            : "You won't be dealt into upcoming hands until you sit back in."}
        </p>
      </div>

      {isOutOfChips ? (
        <button
          type="button"
          onClick={onRebuyAndSitIn}
          className="w-full sm:w-auto px-4 py-2 bg-accent hover:bg-accent-hover font-semibold rounded-lg text-xs sm:text-sm transition-colors text-accent-ink whitespace-nowrap"
        >
          Rebuy &amp; Sit In
        </button>
      ) : (
        <button
          type="button"
          onClick={onSitIn}
          className="w-full sm:w-auto px-4 py-2 bg-amber-400 hover:bg-amber-300 font-semibold rounded-lg text-xs sm:text-sm transition-colors text-[#0B0D0F] whitespace-nowrap"
        >
          Sit Back In
        </button>
      )}
    </div>
  );
}
