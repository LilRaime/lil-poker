import { useMemo, useState } from "react";
import { StartingHandStats } from "../types";

interface StartingHandsMatrixProps {
  hands: StartingHandStats[];
}

type MatrixMetric = "bb_per_100" | "win_rate_pct" | "hands_played";

const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

const METRIC_OPTIONS: Array<{ id: MatrixMetric; label: string }> = [
  { id: "bb_per_100", label: "BB/100" },
  { id: "win_rate_pct", label: "Win %" },
  { id: "hands_played", label: "Hands" },
];

function handCodeAt(row: number, col: number): string {
  if (row === col) {
    return `${RANKS[row]}${RANKS[col]}`;
  }
  if (row < col) {
    return `${RANKS[row]}${RANKS[col]}s`;
  }
  return `${RANKS[col]}${RANKS[row]}o`;
}

function cellBackground(stat: StartingHandStats | undefined, metric: MatrixMetric, maxHands: number): string {
  if (!stat || stat.hands_played === 0) {
    return "rgba(255, 255, 255, 0.02)";
  }
  const sampleWeight = Math.min(1, 0.35 + stat.hands_played / 12);
  if (metric === "hands_played") {
    const alpha = Math.min(0.55, 0.14 + (stat.hands_played / Math.max(1, maxHands)) * 0.41);
    return `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
  }
  if (metric === "win_rate_pct") {
    const diff = stat.win_rate_pct - 50;
    const strength = Math.min(1, Math.abs(diff) / 50) * sampleWeight;
    const alpha = 0.12 + strength * 0.42;
    if (diff > 0) return `rgba(25, 226, 140, ${alpha.toFixed(2)})`;
    if (diff < 0) return `rgba(248, 113, 113, ${alpha.toFixed(2)})`;
    return "rgba(148, 163, 184, 0.14)";
  }
  const strength = Math.min(1, Math.abs(stat.bb_per_100) / 250) * sampleWeight;
  const alpha = 0.12 + strength * 0.46;
  if (stat.bb_per_100 > 0) return `rgba(25, 226, 140, ${alpha.toFixed(2)})`;
  if (stat.bb_per_100 < 0) return `rgba(248, 113, 113, ${alpha.toFixed(2)})`;
  return "rgba(148, 163, 184, 0.14)";
}

function formatMetricValue(stat: StartingHandStats | undefined, metric: MatrixMetric): string {
  if (!stat || stat.hands_played === 0) return "";
  if (metric === "hands_played") return `${stat.hands_played}`;
  if (metric === "win_rate_pct") return `${Math.round(stat.win_rate_pct)}%`;
  const rounded = Math.round(stat.bb_per_100);
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export default function StartingHandsMatrix({ hands }: StartingHandsMatrixProps) {
  const [metric, setMetric] = useState<MatrixMetric>("bb_per_100");
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);

  const byCode = useMemo(() => {
    const map = new Map<string, StartingHandStats>();
    let maxH = 1;
    for (const item of hands) {
      map.set(item.hand, item);
      if (item.hands_played > maxH) {
        maxH = item.hands_played;
      }
    }
    return { map, maxHands: maxH };
  }, [hands]);

  const activeCode = hoveredCode ?? selectedCode;
  const activeStat = activeCode ? byCode.map.get(activeCode) : undefined;

  return (
    <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-rim flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
            Starting Hands (13×13)
          </span>
          <span className="font-mono text-[10px] text-ink-dim hidden sm:inline">
            {hands.length}/169 played · suited upper-right · offsuit lower-left
          </span>
        </div>
        <div className="flex bg-surface border border-rim rounded-lg p-0.5">
          {METRIC_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMetric(opt.id)}
              className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                metric === opt.id ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        <div className="overflow-x-auto">
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px] min-w-[560px]">
            {RANKS.map((_, r) =>
              RANKS.map((__, c) => {
                const code = handCodeAt(r, c);
                const stat = byCode.map.get(code);
                const isPair = r === c;
                const isActive = activeCode === code;
                const bg = cellBackground(stat, metric, byCode.maxHands);
                const sub = formatMetricValue(stat, metric);
                return (
                  <button
                    key={code}
                    type="button"
                    data-testid={`hand-cell-${code}`}
                    onMouseEnter={() => setHoveredCode(code)}
                    onMouseLeave={() => setHoveredCode((prev) => (prev === code ? null : prev))}
                    onClick={() => setSelectedCode((prev) => (prev === code ? null : code))}
                    style={{ backgroundColor: bg }}
                    className={`aspect-square rounded border flex flex-col items-center justify-center leading-none p-0.5 transition-colors ${
                      isActive
                        ? "border-accent ring-1 ring-accent/60"
                        : isPair
                          ? "border-rim-strong"
                          : "border-rim/70"
                    } ${stat ? "text-ink" : "text-ink-dim/70 hover:text-ink-muted"}`}
                    title={
                      stat
                        ? `${code}: ${stat.hands_played} hands, ${stat.win_rate_pct}% win, ${stat.bb_per_100} BB/100`
                        : `${code}: 0 hands`
                    }
                  >
                    <span className="font-mono text-[10px] font-semibold tracking-tight">{code}</span>
                    {sub && (
                      <span className="font-mono text-[9px] tabular-nums opacity-90 mt-0.5 truncate max-w-full">
                        {sub}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-surface border border-rim rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[38px] font-mono text-[11px] tabular-nums">
          {activeCode ? (
            activeStat ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-elevated border border-rim-strong text-ink font-semibold">
                    {activeStat.hand}
                  </span>
                  <span className="text-ink-muted">
                    {activeStat.hands_won}/{activeStat.hands_played} won
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-muted">
                  <span>
                    Win <span className="text-ink">{activeStat.win_rate_pct}%</span>
                  </span>
                  <span>
                    VPIP <span className="text-ink">{activeStat.vpip_pct}%</span>
                  </span>
                  <span>
                    Net BB{" "}
                    <span className={activeStat.net_bb >= 0 ? "text-accent" : "text-rose-400"}>
                      {activeStat.net_bb > 0 ? `+${activeStat.net_bb}` : activeStat.net_bb}
                    </span>
                  </span>
                  <span>
                    BB/100{" "}
                    <span className={activeStat.bb_per_100 >= 0 ? "text-accent font-semibold" : "text-rose-400 font-semibold"}>
                      {activeStat.bb_per_100 > 0 ? `+${activeStat.bb_per_100}` : activeStat.bb_per_100}
                    </span>
                  </span>
                  <span>
                    Chips{" "}
                    <span className={activeStat.net_chips >= 0 ? "text-accent" : "text-rose-400"}>
                      {activeStat.net_chips > 0
                        ? `+${activeStat.net_chips.toLocaleString()}`
                        : activeStat.net_chips.toLocaleString()}
                    </span>
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-ink-dim">
                <span className="px-1.5 py-0.5 rounded bg-elevated border border-rim text-ink-muted font-semibold">
                  {activeCode}
                </span>
                <span>No hands played with this starting hand yet</span>
              </div>
            )
          ) : (
            <span className="text-ink-dim">Hover or click any cell to inspect starting hand stats</span>
          )}
        </div>
      </div>
    </div>
  );
}
