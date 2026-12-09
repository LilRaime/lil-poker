import { useEffect, useMemo, useState } from "react";
import { pokerApi } from "../services/api";
import { DashboardHandEntry, DashboardResponse, ProfitCurvePoint, StreetActionStats } from "../types";
import { IconChart, IconRefresh, IconX } from "./Icons";

interface DashboardModalProps {
  open: boolean;
  onClose: () => void;
}

type ModeFilter = "all" | "cash" | "tournament";
type PeriodFilter = "all" | "24h" | "7d" | "30d";
type CurveUnit = "bb" | "chips";

const MODE_OPTIONS: Array<{ id: ModeFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "cash", label: "Cash" },
  { id: "tournament", label: "Tournament" },
];

const PERIOD_OPTIONS: Array<{ id: PeriodFilter; label: string }> = [
  { id: "all", label: "All Time" },
  { id: "24h", label: "24h" },
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
];

function ProfitCurveChart({ points, unit }: { points: ProfitCurvePoint[]; unit: CurveUnit }) {
  const { pathD, areaD, zeroY, lastVal, minVal, maxVal, lastX, lastY } = useMemo(() => {
    const w = 640;
    const h = 160;
    const padX = 12;
    const padY = 16;

    if (points.length === 0) {
      return { pathD: "", areaD: "", zeroY: h / 2, lastVal: 0, minVal: 0, maxVal: 0, lastX: padX, lastY: h / 2 };
    }

    const values = points.map((p) => (unit === "bb" ? p.cumulative_bb : p.cumulative_chips));
    const rawMin = Math.min(0, ...values);
    const rawMax = Math.max(0, ...values);
    const span = rawMax - rawMin || 1;

    const toY = (v: number) => padY + ((rawMax - v) / span) * (h - padY * 2);
    const toX = (i: number) =>
      points.length === 1 ? w / 2 : padX + (i / (points.length - 1)) * (w - padX * 2);

    const coords = values.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const d = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    const zY = toY(0);
    const area =
      coords.length > 1
        ? `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${zY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zY.toFixed(1)} Z`
        : "";

    return {
      pathD: d,
      areaD: area,
      zeroY: zY,
      lastVal: values[values.length - 1],
      minVal: rawMin,
      maxVal: rawMax,
      lastX: coords[coords.length - 1].x,
      lastY: coords[coords.length - 1].y,
    };
  }, [points, unit]);

  if (points.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center font-mono text-xs text-ink-dim">
        No hands recorded in this range
      </div>
    );
  }

  const positive = lastVal >= 0;
  const strokeColor = positive ? "#19E28C" : "#F87171";
  const fillColor = positive ? "rgba(25, 226, 140, 0.12)" : "rgba(248, 113, 113, 0.12)";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between font-mono text-[11px] text-ink-dim tabular-nums">
        <span>Peak: {maxVal > 0 ? `+${maxVal.toLocaleString()}` : maxVal.toLocaleString()}</span>
        <span className={positive ? "text-accent font-medium" : "text-rose-400 font-medium"}>
          Current: {lastVal > 0 ? `+${lastVal.toLocaleString()}` : lastVal.toLocaleString()} {unit === "bb" ? "BB" : "chips"}
        </span>
        <span>Low: {minVal.toLocaleString()}</span>
      </div>
      <svg viewBox="0 0 640 160" className="w-full h-40 overflow-visible">
        <line
          x1={12}
          y1={zeroY}
          x2={628}
          y2={zeroY}
          stroke="currentColor"
          className="text-rim-strong"
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        {areaD && <path d={areaD} fill={fillColor} />}
        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <circle cx={lastX} cy={lastY} r={3.5} fill={strokeColor} />
      </svg>
    </div>
  );
}

export default function DashboardModal({ open, onClose }: DashboardModalProps) {
  const [mode, setMode] = useState<ModeFilter>("all");
  const [period, setPeriod] = useState<PeriodFilter>("all");
  const [curveUnit, setCurveUnit] = useState<CurveUnit>("bb");
  const [refreshTick, setRefreshTick] = useState(0);

  const [loaded, setLoaded] = useState<{ key: string; response: DashboardResponse } | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const [extraHands, setExtraHands] = useState<DashboardHandEntry[]>([]);
  const [extraTotal, setExtraTotal] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const filterKey = `${mode}:${period}:${refreshTick}`;

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let ignore = false;
    pokerApi
      .getDashboard(mode, period, 50)
      .then((res) => {
        if (!ignore) {
          setLoaded({ key: filterKey, response: res });
          setErrorState(null);
          setExtraHands([]);
          setExtraTotal(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setErrorState({
            key: filterKey,
            message: err?.message || "Failed to load analytics",
          });
        }
      });

    return () => {
      ignore = true;
    };
  }, [open, mode, period, filterKey]);

  if (!open) return null;

  const isLoading = loaded?.key !== filterKey && errorState?.key !== filterKey;
  const error = errorState?.key === filterKey ? errorState.message : null;
  const dash = loaded?.key === filterKey ? loaded.response : loaded?.response ?? null;

  const allHands = dash ? [...dash.recent_hands, ...extraHands] : [];
  const hasMoreHands =
    dash !== null &&
    (extraTotal !== null ? allHands.length < extraTotal : dash.recent_hands.length >= 50 && dash.summary.hands_played > allHands.length);

  const handleLoadMore = async () => {
    if (loadingMore || !dash) return;
    setLoadingMore(true);
    try {
      const res = await pokerApi.getDashboardHands(mode, period, 20, allHands.length);
      setExtraHands((prev) => [...prev, ...res.hands]);
      setExtraTotal(res.total);
    } catch {
    } finally {
      setLoadingMore(false);
    }
  };

  const streetRows: Array<{ label: string; stats: StreetActionStats; highlight?: boolean }> = dash
    ? [
        { label: "Pre-Flop", stats: dash.streets.preflop },
        { label: "Flop", stats: dash.streets.flop },
        { label: "Turn", stats: dash.streets.turn },
        { label: "River", stats: dash.streets.river },
        { label: "Overall", stats: dash.actions_overall, highlight: true },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-canvas/85 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-rim-strong rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-6 py-4 border-b border-rim bg-subtle flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <IconChart className="w-4 h-4 text-accent" />
            <div>
              <h2 className="font-mono text-xs sm:text-sm uppercase tracking-widest text-ink font-semibold">
                Player Analytics
              </h2>
              {dash && (
                <p className="font-mono text-[11px] text-ink-muted">
                  {dash.user.username} · {dash.user.chips.toLocaleString()} chips
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-surface border border-rim rounded-lg p-0.5">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    mode === opt.id
                      ? "bg-elevated text-accent"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex bg-surface border border-rim rounded-lg p-0.5">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] transition-colors ${
                    period === opt.id
                      ? "bg-elevated text-accent"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
              title="Refresh"
            >
              <IconRefresh className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-accent" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
              title="Close"
            >
              <IconX className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-6 text-center space-y-3">
              <p className="text-sm text-rose-400">{error}</p>
              <button
                type="button"
                onClick={() => setRefreshTick((t) => t + 1)}
                className="px-4 py-2 bg-surface hover:bg-elevated border border-rim rounded-lg text-xs font-medium text-ink transition-colors"
              >
                Retry
              </button>
            </div>
          ) : isLoading && !dash ? (
            <div className="py-16 text-center font-mono text-xs text-ink-muted">
              Loading analytics...
            </div>
          ) : dash && dash.summary.hands_played === 0 ? (
            <div className="py-16 text-center space-y-2 border border-dashed border-rim rounded-xl">
              <p className="font-mono text-sm text-ink">No hands played yet</p>
              <p className="text-xs text-ink-muted">
                Complete hands at any table to populate winrate, street frequencies, and profit curve.
              </p>
            </div>
          ) : dash ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">Win Rate</div>
                  <div className="font-mono text-xl font-semibold text-ink tabular-nums mt-1">
                    {dash.summary.win_rate_pct}%
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    {dash.summary.hands_won}/{dash.summary.hands_played} hands
                  </div>
                </div>

                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">BB / 100</div>
                  <div
                    className={`font-mono text-xl font-semibold tabular-nums mt-1 ${
                      dash.summary.bb_per_100 >= 0 ? "text-accent" : "text-rose-400"
                    }`}
                  >
                    {dash.summary.bb_per_100 > 0 ? `+${dash.summary.bb_per_100}` : dash.summary.bb_per_100}
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    {dash.summary.net_bb > 0 ? `+${dash.summary.net_bb}` : dash.summary.net_bb} BB net
                  </div>
                </div>

                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">Net Profit</div>
                  <div
                    className={`font-mono text-xl font-semibold tabular-nums mt-1 ${
                      dash.summary.net_chips >= 0 ? "text-accent" : "text-rose-400"
                    }`}
                  >
                    {dash.summary.net_chips > 0
                      ? `+${dash.summary.net_chips.toLocaleString()}`
                      : dash.summary.net_chips.toLocaleString()}
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    Max pot: {dash.summary.biggest_pot_won.toLocaleString()}
                  </div>
                </div>

                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">VPIP / PFR</div>
                  <div className="font-mono text-xl font-semibold text-ink tabular-nums mt-1">
                    {dash.summary.vpip_pct}% <span className="text-ink-dim text-sm">/</span> {dash.summary.pfr_pct}%
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    Saw flop: {dash.summary.saw_flop_pct}%
                  </div>
                </div>

                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">WTSD / W$SD</div>
                  <div className="font-mono text-xl font-semibold text-ink tabular-nums mt-1">
                    {dash.summary.wtsd_pct}% <span className="text-ink-dim text-sm">/</span> {dash.summary.wsd_pct}%
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    WWSF: {dash.summary.wwsf_pct}%
                  </div>
                </div>

                <div className="bg-subtle border border-rim rounded-xl p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">AF / AFq</div>
                  <div className="font-mono text-xl font-semibold text-ink tabular-nums mt-1">
                    {dash.summary.aggression_factor} <span className="text-ink-dim text-sm">/</span> {dash.summary.aggression_freq_pct}%
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                    Avg pot: {dash.summary.avg_pot_won.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="bg-subtle border border-rim rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                    Profit Curve
                  </span>
                  <div className="flex bg-surface border border-rim rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setCurveUnit("bb")}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                        curveUnit === "bb" ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      BB
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurveUnit("chips")}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                        curveUnit === "chips" ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Chips
                    </button>
                  </div>
                </div>
                <ProfitCurveChart points={dash.profit_curve} unit={curveUnit} />
              </div>

              <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-rim flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                    Actions by Street
                  </span>
                  <span className="font-mono text-[11px] text-ink-dim">
                    Fold % · Facing Bet Reactions · AF
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-rim font-mono text-[10px] uppercase tracking-wider text-ink-dim">
                        <th className="py-2.5 px-4">Street</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                        <th className="py-2.5 px-3 text-right">Fold %</th>
                        <th className="py-2.5 px-3 text-right">Fold to Bet</th>
                        <th className="py-2.5 px-3 text-right">Check %</th>
                        <th className="py-2.5 px-3 text-right">Call %</th>
                        <th className="py-2.5 px-3 text-right">Raise %</th>
                        <th className="py-2.5 px-3 text-right">All-In %</th>
                        <th className="py-2.5 px-4 text-right">AF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rim/60 font-mono text-xs tabular-nums">
                      {streetRows.map((row) => (
                        <tr
                          key={row.label}
                          className={row.highlight ? "bg-surface/70 text-ink font-medium" : "text-ink-muted"}
                        >
                          <td className="py-2.5 px-4 font-sans text-xs text-ink font-medium">{row.label}</td>
                          <td className="py-2.5 px-3 text-right">{row.stats.total_actions}</td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <span className="w-12 h-1 bg-elevated rounded-full overflow-hidden hidden sm:inline-block">
                                <span
                                  className="block h-full bg-rose-400"
                                  style={{ width: `${Math.min(100, row.stats.fold_pct)}%` }}
                                />
                              </span>
                              <span className="text-ink">{row.stats.fold_pct}%</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-amber-400">
                            {row.stats.facing_bet_count > 0 ? `${row.stats.fold_to_bet_pct}%` : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right">{row.stats.check_pct}%</td>
                          <td className="py-2.5 px-3 text-right">{row.stats.call_pct}%</td>
                          <td className="py-2.5 px-3 text-right text-accent">{row.stats.raise_pct}%</td>
                          <td className="py-2.5 px-3 text-right">{row.stats.all_in_pct}%</td>
                          <td className="py-2.5 px-4 text-right text-ink">{row.stats.aggression_factor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {dash.positions.length > 0 && (
                <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-rim">
                    <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                      Positions
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-rim font-mono text-[10px] uppercase tracking-wider text-ink-dim">
                          <th className="py-2.5 px-4">Pos</th>
                          <th className="py-2.5 px-3 text-right">Hands</th>
                          <th className="py-2.5 px-3 text-right">Win %</th>
                          <th className="py-2.5 px-3 text-right">VPIP %</th>
                          <th className="py-2.5 px-3 text-right">PFR %</th>
                          <th className="py-2.5 px-3 text-right">Net BB</th>
                          <th className="py-2.5 px-4 text-right">BB/100</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rim/60 font-mono text-xs tabular-nums">
                        {dash.positions.map((pos) => (
                          <tr key={pos.position} className="text-ink-muted">
                            <td className="py-2 px-4 text-ink font-semibold">{pos.position}</td>
                            <td className="py-2 px-3 text-right">{pos.hands_played}</td>
                            <td className="py-2 px-3 text-right">{pos.win_rate_pct}%</td>
                            <td className="py-2 px-3 text-right">{pos.vpip_pct}%</td>
                            <td className="py-2 px-3 text-right">{pos.pfr_pct}%</td>
                            <td
                              className={`py-2 px-3 text-right ${
                                pos.net_bb >= 0 ? "text-accent" : "text-rose-400"
                              }`}
                            >
                              {pos.net_bb > 0 ? `+${pos.net_bb}` : pos.net_bb}
                            </td>
                            <td
                              className={`py-2 px-4 text-right ${
                                pos.bb_per_100 >= 0 ? "text-accent" : "text-rose-400"
                              }`}
                            >
                              {pos.bb_per_100 > 0 ? `+${pos.bb_per_100}` : pos.bb_per_100}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {allHands.length > 0 && (
                <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-rim flex items-center justify-between">
                    <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                      Recent Hands
                    </span>
                    <span className="font-mono text-[11px] text-ink-dim tabular-nums">
                      Showing {allHands.length}
                    </span>
                  </div>
                  <div className="divide-y divide-rim/60">
                    {allHands.map((hand) => (
                      <div
                        key={hand.hand_id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                          <span className="font-mono text-[11px] text-ink-dim tabular-nums">
                            #{hand.hand_num}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-rim bg-surface text-ink">
                            {hand.position || "—"}
                          </span>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {hand.small_blind}/{hand.big_blind} · {hand.game_mode}
                          </span>
                          {hand.board.length > 0 && (
                            <span className="font-mono text-[11px] text-ink bg-surface border border-rim px-2 py-0.5 rounded">
                              {hand.board.join(" ")}
                            </span>
                          )}
                          {hand.hand_rank ? (
                            <span className="text-ink-muted text-[11px]">{hand.hand_rank}</span>
                          ) : hand.folded_phase ? (
                            <span className="font-mono text-[10px] text-ink-dim uppercase">
                              folded {hand.folded_phase}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-3 font-mono tabular-nums">
                          <span
                            className={`text-xs font-semibold ${
                              hand.net_chips > 0
                                ? "text-accent"
                                : hand.net_chips < 0
                                  ? "text-rose-400"
                                  : "text-ink-muted"
                            }`}
                          >
                            {hand.net_chips > 0
                              ? `+${hand.net_chips.toLocaleString()}`
                              : hand.net_chips.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-ink-dim">
                            ({hand.net_bb > 0 ? `+${hand.net_bb}` : hand.net_bb} BB)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {hasMoreHands && (
                    <div className="p-3 border-t border-rim text-center">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={handleLoadMore}
                        className="px-4 py-1.5 rounded-lg bg-surface hover:bg-elevated border border-rim text-xs font-medium text-ink-muted hover:text-ink transition-colors disabled:opacity-40"
                      >
                        {loadingMore ? "Loading..." : "Load more hands"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
