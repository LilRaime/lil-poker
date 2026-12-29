import { useEffect, useMemo, useState } from "react";
import { pokerApi } from "../services/api";
import {
  DashboardHandEntry,
  DashboardResponse,
  LeaderboardResponse,
  ProfitCurvePoint,
  StreetActionStats,
} from "../types";
import HandReplayerModal from "./HandReplayerModal";
import StartingHandsMatrix from "./StartingHandsMatrix";
import { IconChart, IconDownload, IconRefresh, IconTrophy, IconX } from "./Icons";

interface DashboardModalProps {
  open: boolean;
  onClose: () => void;
}

type ActiveTab = "stats" | "leaderboard";
type ModeFilter = "all" | "cash" | "tournament";
type PeriodFilter = "all" | "24h" | "7d" | "30d";
type OpponentFilter = "all" | "humans" | "bots";
type CurveUnit = "bb" | "chips";
type LeaderboardSort = "bb_per_100" | "net_chips" | "chips" | "hands_played";

const OPPONENT_OPTIONS: Array<{ id: OpponentFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "humans", label: "Humans" },
  { id: "bots", label: "Bots" },
];

const LEADERBOARD_SORT_OPTIONS: Array<{ id: LeaderboardSort; label: string }> = [
  { id: "bb_per_100", label: "BB/100" },
  { id: "net_chips", label: "Net Chips" },
  { id: "chips", label: "Chips" },
  { id: "hands_played", label: "Hands" },
];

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

function ProfitCurveChart({
  points,
  unit,
  showEV,
}: {
  points: ProfitCurvePoint[];
  unit: CurveUnit;
  showEV: boolean;
}) {
  const { pathD, areaD, evPathD, zeroY, lastVal, lastEVVal, minVal, maxVal, lastX, lastY, lastEVY } = useMemo(() => {
    const w = 640;
    const h = 160;
    const padX = 12;
    const padY = 16;

    if (points.length === 0) {
      return {
        pathD: "",
        areaD: "",
        evPathD: "",
        zeroY: h / 2,
        lastVal: 0,
        lastEVVal: 0,
        minVal: 0,
        maxVal: 0,
        lastX: padX,
        lastY: h / 2,
        lastEVY: h / 2,
      };
    }

    const values = points.map((p) => (unit === "bb" ? p.cumulative_bb : p.cumulative_chips));
    const evValues = points.map((p) => (unit === "bb" ? p.cumulative_ev_bb : p.cumulative_ev_chips));
    const combined = showEV ? [...values, ...evValues] : values;
    const rawMin = Math.min(0, ...combined);
    const rawMax = Math.max(0, ...combined);
    const span = rawMax - rawMin || 1;

    const toY = (v: number) => padY + ((rawMax - v) / span) * (h - padY * 2);
    const toX = (i: number) =>
      points.length === 1 ? w / 2 : padX + (i / (points.length - 1)) * (w - padX * 2);

    const coords = values.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const evCoords = evValues.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const d = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    const evD = evCoords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    const zY = toY(0);
    const area =
      coords.length > 1
        ? `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${zY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zY.toFixed(1)} Z`
        : "";

    return {
      pathD: d,
      areaD: area,
      evPathD: evD,
      zeroY: zY,
      lastVal: values[values.length - 1],
      lastEVVal: evValues[evValues.length - 1],
      minVal: rawMin,
      maxVal: rawMax,
      lastX: coords[coords.length - 1].x,
      lastY: coords[coords.length - 1].y,
      lastEVY: evCoords[evCoords.length - 1].y,
    };
  }, [points, unit, showEV]);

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
  const unitLabel = unit === "bb" ? "BB" : "chips";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-ink-dim tabular-nums">
        <span>Peak: {maxVal > 0 ? `+${maxVal.toLocaleString()}` : maxVal.toLocaleString()}</span>
        <div className="flex flex-wrap items-center gap-3">
          <span className={positive ? "text-accent font-medium" : "text-rose-400 font-medium"}>
            <span
              className="inline-block w-2.5 h-0.5 mr-1.5 align-middle"
              style={{ backgroundColor: strokeColor }}
            />
            Actual: {lastVal > 0 ? `+${lastVal.toLocaleString()}` : lastVal.toLocaleString()} {unitLabel}
          </span>
          {showEV && (
            <span className="text-amber-400 font-medium">
              <span className="inline-block w-2.5 h-0 mr-1.5 align-middle border-t-2 border-dashed border-amber-400" />
              All-in EV: {lastEVVal > 0 ? `+${lastEVVal.toLocaleString()}` : lastEVVal.toLocaleString()} {unitLabel}
            </span>
          )}
        </div>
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
        {showEV && evPathD && (
          <path
            d={evPathD}
            fill="none"
            stroke="#F59E0B"
            strokeWidth={1.75}
            strokeDasharray="5 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <circle cx={lastX} cy={lastY} r={3.5} fill={strokeColor} />
        {showEV && <circle cx={lastX} cy={lastEVY} r={3} fill="#F59E0B" />}
      </svg>
    </div>
  );
}

export default function DashboardModal({ open, onClose }: DashboardModalProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("stats");
  const [mode, setMode] = useState<ModeFilter>("all");
  const [period, setPeriod] = useState<PeriodFilter>("all");
  const [opponent, setOpponent] = useState<OpponentFilter>("all");
  const [curveUnit, setCurveUnit] = useState<CurveUnit>("bb");
  const [showEV, setShowEV] = useState(true);
  const [lbSort, setLbSort] = useState<LeaderboardSort>("bb_per_100");
  const [includeBots, setIncludeBots] = useState(false);
  const [replayHandId, setReplayHandId] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [loaded, setLoaded] = useState<{ key: string; response: DashboardResponse } | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const [lbLoaded, setLbLoaded] = useState<{ key: string; response: LeaderboardResponse } | null>(null);
  const [lbErrorState, setLbErrorState] = useState<{ key: string; message: string } | null>(null);
  const [extraHands, setExtraHands] = useState<DashboardHandEntry[]>([]);
  const [extraTotal, setExtraTotal] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const filterKey = `${mode}:${period}:${opponent}:${refreshTick}`;
  const lbKey = `${mode}:${period}:${opponent}:${lbSort}:${includeBots}:${refreshTick}`;

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && replayHandId === null) onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose, replayHandId]);

  useEffect(() => {
    if (!open || activeTab !== "stats") return;
    let ignore = false;
    pokerApi
      .getDashboard(mode, period, 50, opponent)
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
  }, [open, activeTab, mode, period, opponent, filterKey]);

  useEffect(() => {
    if (!open || activeTab !== "leaderboard") return;
    let ignore = false;
    pokerApi
      .getLeaderboard(mode, period, lbSort, includeBots, 50, opponent)
      .then((res) => {
        if (!ignore) {
          setLbLoaded({ key: lbKey, response: res });
          setLbErrorState(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setLbErrorState({
            key: lbKey,
            message: err?.message || "Failed to load leaderboard",
          });
        }
      });
    return () => {
      ignore = true;
    };
  }, [open, activeTab, mode, period, opponent, lbSort, includeBots, lbKey]);

  if (!open) return null;

  const isLoading = loaded?.key !== filterKey && errorState?.key !== filterKey;
  const error = errorState?.key === filterKey ? errorState.message : null;
  const dash = loaded?.key === filterKey ? loaded.response : loaded?.response ?? null;
  const lbLoading = lbLoaded?.key !== lbKey && lbErrorState?.key !== lbKey;
  const lbError = lbErrorState?.key === lbKey ? lbErrorState.message : null;
  const lb = lbLoaded?.key === lbKey ? lbLoaded.response : lbLoaded?.response ?? null;
  const currentUserId = dash?.user.uuid ?? localStorage.getItem("poker_id") ?? "";

  const allHands = dash ? [...dash.recent_hands, ...extraHands] : [];
  const hasMoreHands =
    dash !== null &&
    (extraTotal !== null ? allHands.length < extraTotal : dash.recent_hands.length >= 50 && dash.summary.hands_played > allHands.length);

  const handleLoadMore = async () => {
    if (loadingMore || !dash) return;
    setLoadingMore(true);
    try {
      const res = await pokerApi.getDashboardHands(mode, period, 20, allHands.length, opponent);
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
              <button
                type="button"
                onClick={() => setActiveTab("stats")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  activeTab === "stats" ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                My Stats
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("leaderboard")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition-colors ${
                  activeTab === "leaderboard" ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                <IconTrophy className="w-3 h-3" />
                <span>Leaderboard</span>
              </button>
            </div>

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
              {OPPONENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOpponent(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    opponent === opt.id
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
              <IconRefresh
                className={`w-3.5 h-3.5 ${(activeTab === "stats" ? isLoading : lbLoading) ? "animate-spin text-accent" : ""}`}
              />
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
          {activeTab === "leaderboard" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap bg-subtle border border-rim rounded-lg p-0.5">
                  {LEADERBOARD_SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLbSort(opt.id)}
                      className={`px-2.5 py-1 rounded-md font-mono text-[11px] transition-colors ${
                        lbSort === opt.id ? "bg-elevated text-accent" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer select-none bg-subtle border border-rim rounded-lg px-2.5 py-1.5">
                  <input
                    type="checkbox"
                    checked={includeBots}
                    onChange={(e) => setIncludeBots(e.target.checked)}
                    className="accent-[#19E28C] rounded"
                  />
                  <span>Include bots</span>
                </label>
              </div>

              {lbError ? (
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-6 text-center text-sm text-rose-400">
                  {lbError}
                </div>
              ) : lbLoading && !lb ? (
                <div className="py-16 text-center font-mono text-xs text-ink-muted">
                  Loading leaderboard...
                </div>
              ) : !lb || lb.entries.length === 0 ? (
                <div className="py-16 text-center border border-dashed border-rim rounded-xl font-mono text-xs text-ink-muted">
                  No ranked players yet
                </div>
              ) : (
                <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-rim font-mono text-[10px] uppercase tracking-wider text-ink-dim">
                          <th className="py-2.5 px-4">#</th>
                          <th className="py-2.5 px-3">Player</th>
                          <th className="py-2.5 px-3 text-right">Chips</th>
                          <th className="py-2.5 px-3 text-right">Hands</th>
                          <th className="py-2.5 px-3 text-right">Win %</th>
                          <th className="py-2.5 px-3 text-right">Net Chips</th>
                          <th className="py-2.5 px-4 text-right">BB/100</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rim/60 font-mono text-xs tabular-nums">
                        {lb.entries.map((entry) => {
                          const isMe = entry.uuid === currentUserId;
                          return (
                            <tr
                              key={entry.uuid}
                              className={isMe ? "bg-accent/10 text-ink" : "text-ink-muted"}
                            >
                              <td className="py-2.5 px-4 text-ink font-semibold">{entry.rank}</td>
                              <td className="py-2.5 px-3 font-sans text-xs text-ink">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className={isMe ? "font-semibold text-accent" : "font-medium"}>
                                    {entry.username}
                                  </span>
                                  {entry.is_guest && (
                                    <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-surface border border-rim text-ink-dim">
                                      guest
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right text-ink">
                                {entry.chips.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right">{entry.hands_played}</td>
                              <td className="py-2.5 px-3 text-right">{entry.win_rate_pct}%</td>
                              <td
                                className={`py-2.5 px-3 text-right ${
                                  entry.net_chips > 0
                                    ? "text-accent"
                                    : entry.net_chips < 0
                                      ? "text-rose-400"
                                      : "text-ink-muted"
                                }`}
                              >
                                {entry.net_chips > 0
                                  ? `+${entry.net_chips.toLocaleString()}`
                                  : entry.net_chips.toLocaleString()}
                              </td>
                              <td
                                className={`py-2.5 px-4 text-right font-semibold ${
                                  entry.bb_per_100 > 0
                                    ? "text-accent"
                                    : entry.bb_per_100 < 0
                                      ? "text-rose-400"
                                      : "text-ink-muted"
                                }`}
                              >
                                {entry.bb_per_100 > 0 ? `+${entry.bb_per_100}` : entry.bb_per_100}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : error ? (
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
                    {dash.summary.ev_bb_per_100 !== dash.summary.bb_per_100 && (
                      <span className="text-amber-400 ml-1.5">
                        · EV: {dash.summary.ev_bb_per_100 > 0 ? `+${dash.summary.ev_bb_per_100}` : dash.summary.ev_bb_per_100}
                      </span>
                    )}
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
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                    Profit Curve
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEV((v) => !v)}
                      className={`px-2 py-0.5 rounded-lg border font-mono text-[11px] transition-colors ${
                        showEV
                          ? "bg-amber-500/15 border-amber-500/45 text-amber-400"
                          : "bg-surface border-rim text-ink-muted hover:text-ink"
                      }`}
                    >
                      All-in EV
                    </button>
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
                </div>
                <ProfitCurveChart points={dash.profit_curve} unit={curveUnit} showEV={showEV} />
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
                          <th className="py-2.5 px-3 text-right">Net Chips</th>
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
                                pos.net_chips >= 0 ? "text-accent" : "text-rose-400"
                              }`}
                            >
                              {pos.net_chips > 0
                                ? `+${pos.net_chips.toLocaleString()}`
                                : pos.net_chips.toLocaleString()}
                            </td>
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

              <StartingHandsMatrix hands={dash.starting_hands ?? []} />

              {allHands.length > 0 && (
                <div className="bg-subtle border border-rim rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-rim flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs uppercase tracking-wider text-ink font-medium">
                        Recent Hands
                      </span>
                      <span className="font-mono text-[11px] text-ink-dim tabular-nums">
                        Showing {allHands.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={pokerApi.getDashboardExportUrl(mode, period, "csv", opponent)}
                        download="lil-poker-hands.csv"
                        className="px-2.5 py-1 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink font-mono text-[11px] flex items-center gap-1.5 transition-colors"
                      >
                        <IconDownload className="w-3 h-3" />
                        <span>CSV</span>
                      </a>
                      <a
                        href={pokerApi.getDashboardExportUrl(mode, period, "txt", opponent)}
                        download="lil-poker-hands.txt"
                        className="px-2.5 py-1 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink font-mono text-[11px] flex items-center gap-1.5 transition-colors"
                      >
                        <IconDownload className="w-3 h-3" />
                        <span>TXT</span>
                      </a>
                    </div>
                  </div>
                  <div className="divide-y divide-rim/60">
                    {allHands.map((hand) => (
                      <button
                        key={hand.hand_id}
                        type="button"
                        onClick={() => setReplayHandId(hand.hand_id)}
                        className="w-full text-left px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-elevated/60 transition-colors group"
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
                          {hand.hole_cards && hand.hole_cards.length > 0 && (
                            <span className="font-mono text-[11px] text-accent bg-accent/10 border border-accent/30 px-2 py-0.5 rounded">
                              {hand.hole_cards.join(" ")}
                            </span>
                          )}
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
                          <span className="text-[10px] text-ink-dim group-hover:text-accent transition-colors hidden sm:inline">
                            Replay →
                          </span>
                        </div>
                      </button>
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

      {replayHandId !== null && (
        <HandReplayerModal
          handId={replayHandId}
          currentUserId={currentUserId}
          onClose={() => setReplayHandId(null)}
        />
      )}
    </div>
  );
}
