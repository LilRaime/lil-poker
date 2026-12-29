import { useEffect, useMemo, useState } from "react";
import { pokerApi } from "../services/api";
import { HandReplayAction, HandReplayResponse } from "../types";
import Card from "./Card";
import {
  IconChevronLeft,
  IconChevronRight,
  IconPause,
  IconPlay,
  IconSkipBack,
  IconSkipForward,
  IconX,
} from "./Icons";

interface HandReplayerModalProps {
  handId: number;
  currentUserId: string;
  onClose: () => void;
}

interface ReplayStep {
  kind: "deal" | "action" | "result";
  phase: string;
  boardCount: number;
  pot: number;
  action?: HandReplayAction;
}

function boardCountForPhase(phase: string, maxBoard: number): number {
  switch (phase) {
    case "preflop":
      return 0;
    case "flop":
      return Math.min(3, maxBoard);
    case "turn":
      return Math.min(4, maxBoard);
    case "river":
    case "showdown":
      return Math.min(5, maxBoard);
    default:
      return 0;
  }
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case "preflop":
      return "Pre-Flop";
    case "flop":
      return "Flop";
    case "turn":
      return "Turn";
    case "river":
      return "River";
    case "showdown":
      return "Showdown";
    default:
      return phase;
  }
}

function actionBadgeClass(action: string): string {
  switch (action) {
    case "fold":
      return "bg-rose-500/15 text-rose-400 border-rose-500/30";
    case "check":
      return "bg-elevated text-ink-muted border-rim-strong";
    case "call":
      return "bg-sky-500/15 text-sky-400 border-sky-500/30";
    case "raise":
      return "bg-accent/15 text-accent border-accent/40";
    case "all_in":
      return "bg-amber-500/15 text-amber-400 border-amber-500/40";
    default:
      return "bg-subtle text-ink-muted border-rim";
  }
}

function actionLabel(a: HandReplayAction): string {
  const name = a.action === "all_in" ? "ALL-IN" : a.action.toUpperCase();
  if (a.amount > 0) {
    return `${name} ${a.amount.toLocaleString()}`;
  }
  return name;
}

export default function HandReplayerModal({ handId, currentUserId, onClose }: HandReplayerModalProps) {
  const [replay, setReplay] = useState<HandReplayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let ignore = false;
    pokerApi
      .getHandReplay(handId)
      .then((res) => {
        if (!ignore) {
          setReplay(res);
          setError(null);
          setStepIdx(0);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err?.message || "Failed to load hand replay");
        }
      });
    return () => {
      ignore = true;
    };
  }, [handId]);

  const steps = useMemo<ReplayStep[]>(() => {
    if (!replay) return [];
    const maxBoard = replay.board.length;
    const initialPot = Math.min(replay.pot_total, replay.small_blind + replay.big_blind);
    const list: ReplayStep[] = [
      { kind: "deal", phase: "preflop", boardCount: 0, pot: initialPot },
    ];
    for (const action of replay.actions) {
      list.push({
        kind: "action",
        phase: action.phase,
        boardCount: boardCountForPhase(action.phase, maxBoard),
        pot: action.pot_before + action.amount,
        action,
      });
    }
    list.push({
      kind: "result",
      phase: replay.reached_phase || "showdown",
      boardCount: maxBoard,
      pot: replay.pot_total,
    });
    return list;
  }, [replay]);

  const maxStep = Math.max(0, steps.length - 1);

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= maxStep) {
          setPlaying(false);
          return maxStep;
        }
        return prev + 1;
      });
    }, 900);
    return () => clearInterval(timer);
  }, [playing, maxStep, steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft") {
        setPlaying(false);
        setStepIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === "ArrowRight") {
        setPlaying(false);
        setStepIdx((prev) => Math.min(maxStep, prev + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, maxStep]);

  const currentStep = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))];

  const streetJumps = useMemo(() => {
    const jumps: Array<{ phase: string; index: number }> = [];
    const seen = new Set<string>();
    steps.forEach((s, idx) => {
      if (s.kind !== "result" && !seen.has(s.phase)) {
        seen.add(s.phase);
        jumps.push({ phase: s.phase, index: idx });
      }
    });
    return jumps;
  }, [steps]);

  const playerStateByUser = useMemo(() => {
    const map = new Map<string, { lastAction?: HandReplayAction; folded: boolean }>();
    if (!replay) return map;
    for (const p of replay.players) {
      map.set(p.user_id, { folded: false });
    }
    const limit = currentStep?.kind === "result" ? replay.actions.length : stepIdx;
    for (let i = 0; i < Math.min(limit, replay.actions.length); i++) {
      const a = replay.actions[i];
      const prev = map.get(a.user_id) ?? { folded: false };
      map.set(a.user_id, {
        lastAction: a,
        folded: prev.folded || a.action === "fold",
      });
    }
    return map;
  }, [replay, currentStep, stepIdx]);

  const visibleBoard = replay && currentStep ? replay.board.slice(0, currentStep.boardCount) : [];
  const activeEquityStreet =
    currentStep?.kind === "result"
      ? replay?.equities?.river
        ? "river"
        : replay?.equities?.turn
          ? "turn"
          : replay?.equities?.flop
            ? "flop"
            : "preflop"
      : currentStep?.phase || "preflop";
  const streetEquities = replay?.equities?.[activeEquityStreet];
  const heroStreetTrail = useMemo(() => {
    if (!replay?.equities) return [];
    const order = ["preflop", "flop", "turn", "river"];
    return order
      .map((street) => {
        const entry = replay.equities?.[street]?.[currentUserId];
        return entry ? { street, ...entry } : null;
      })
      .filter((x): x is { street: string; equity_pct: number; outs: number } => x !== null);
  }, [replay, currentUserId]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-canvas/90 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-surface border border-rim-strong rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-rim bg-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-mono text-xs sm:text-sm uppercase tracking-widest text-ink font-semibold">
              {replay ? `Hand #${replay.hand_num} Replay` : "Hand Replay"}
            </h3>
            {replay && (
              <p className="font-mono text-[11px] text-ink-muted truncate">
                #{replay.room_id} · {replay.small_blind}/{replay.big_blind} {replay.game_mode} · Pot {replay.pot_total.toLocaleString()}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
            title="Close replay"
          >
            <IconX className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs rounded-xl p-6 text-center">
              {error}
            </div>
          ) : !replay || !currentStep ? (
            <div className="py-16 text-center font-mono text-xs text-ink-muted">
              Loading replay...
            </div>
          ) : (
            <>
              <div className="bg-subtle border border-rim rounded-2xl p-4 sm:p-5 flex flex-col items-center gap-3">
                <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-wider">
                  <span className="px-2 py-0.5 rounded bg-surface border border-rim text-ink-muted">
                    {currentStep.kind === "result" ? "Result" : phaseLabel(currentStep.phase)}
                  </span>
                  <span className="text-ink-dim">·</span>
                  <span className="text-accent font-semibold tabular-nums">
                    Pot {currentStep.pot.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center justify-center gap-2 min-h-[78px]">
                  {[0, 1, 2, 3, 4].map((slot) =>
                    visibleBoard[slot] ? (
                      <Card
                        key={`${slot}-${visibleBoard[slot]}`}
                        cardStr={visibleBoard[slot]}
                        className="w-[46px] h-[64px] sm:w-[52px] sm:h-[74px]"
                      />
                    ) : (
                      <div
                        key={slot}
                        className="w-[46px] h-[64px] sm:w-[52px] sm:h-[74px] rounded-[7px] border border-dashed border-rim-strong/70 bg-canvas/30"
                      />
                    )
                  )}
                </div>

                <div className="font-mono text-xs text-ink text-center min-h-[20px]">
                  {currentStep.kind === "deal" && (
                    <span className="text-ink-muted">Cards dealt · Blinds posted</span>
                  )}
                  {currentStep.kind === "action" && currentStep.action && (
                    <span className="inline-flex items-center gap-2">
                      <span className="font-semibold text-ink">{currentStep.action.username}</span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${actionBadgeClass(
                          currentStep.action.action
                        )}`}
                      >
                        {actionLabel(currentStep.action)}
                      </span>
                    </span>
                  )}
                  {currentStep.kind === "result" && (
                    <span className="text-accent font-medium">
                      {replay.players
                        .filter((p) => p.won_hand)
                        .map((p) => `${p.username} +${p.net_chips.toLocaleString()}${p.hand_rank ? ` (${p.hand_rank})` : ""}`)
                        .join(" · ") || "Hand completed"}
                    </span>
                  )}
                </div>
              </div>

              {heroStreetTrail.length > 0 && (
                <div className="bg-subtle border border-rim rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">
                    Your Equity
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                    {heroStreetTrail.map((item, idx) => (
                      <span key={item.street} className="inline-flex items-center gap-1.5">
                        {idx > 0 && <span className="text-ink-dim">→</span>}
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            activeEquityStreet === item.street
                              ? "bg-accent/15 border-accent/50 text-accent font-semibold"
                              : "bg-surface border-rim text-ink-muted"
                          }`}
                        >
                          {phaseLabel(item.street)} {item.equity_pct.toFixed(1)}%
                          {item.outs > 0 ? ` · ${item.outs} outs` : ""}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {replay.players.map((p) => {
                  const st = playerStateByUser.get(p.user_id);
                  const isActor =
                    currentStep.kind === "action" && currentStep.action?.user_id === p.user_id;
                  const isHero = p.user_id === currentUserId;
                  const isResult = currentStep.kind === "result";
                  const eq = streetEquities?.[p.user_id];
                  return (
                    <div
                      key={p.user_id}
                      className={`rounded-xl border p-3 flex flex-col gap-2 transition-colors ${
                        isActor
                          ? "bg-accent/10 border-accent/60"
                          : isResult && p.won_hand
                            ? "bg-accent/5 border-accent/40"
                            : "bg-subtle border-rim"
                      } ${st?.folded && !isResult ? "opacity-55" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-rim text-ink-muted">
                              {p.position || "—"}
                            </span>
                            <span className="text-xs font-semibold text-ink truncate">
                              {p.username}
                            </span>
                            {isHero && (
                              <span className="font-mono text-[9px] uppercase text-accent">you</span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums">
                            {isResult ? (
                              <span className={p.net_chips >= 0 ? "text-accent" : "text-rose-400"}>
                                {p.net_chips > 0 ? `+${p.net_chips.toLocaleString()}` : p.net_chips.toLocaleString()}{" "}
                                ({p.net_bb > 0 ? `+${p.net_bb}` : p.net_bb} BB)
                              </span>
                            ) : st?.lastAction ? (
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded border text-[10px] ${actionBadgeClass(
                                  st.lastAction.action
                                )}`}
                              >
                                {actionLabel(st.lastAction)}
                              </span>
                            ) : (
                              <span className="text-ink-dim">Waiting</span>
                            )}
                          </div>
                          {isResult && p.hand_rank && (
                            <div className="text-[10px] text-ink-muted truncate">{p.hand_rank}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          {p.hole_cards && p.hole_cards.length > 0 ? (
                            p.hole_cards.map((c, idx) => (
                              <Card key={`${p.user_id}-${idx}`} cardStr={c} className="w-8 h-11" />
                            ))
                          ) : (
                            <>
                              <Card faceDown className="w-8 h-11" />
                              <Card faceDown className="w-8 h-11" />
                            </>
                          )}
                        </div>
                      </div>
                      {eq && (
                        <div className="space-y-1 pt-1 border-t border-rim/60">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                            <span className="text-ink-muted">
                              Equity <span className="text-ink font-semibold">{eq.equity_pct.toFixed(1)}%</span>
                            </span>
                            {eq.outs > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-400">
                                {eq.outs} outs
                              </span>
                            )}
                          </div>
                          <div className="h-1 w-full bg-surface rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                eq.equity_pct >= 50 ? "bg-accent" : "bg-sky-400"
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, eq.equity_pct))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {streetJumps.length > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {streetJumps.map((j) => (
                    <button
                      key={j.phase}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setStepIdx(j.index);
                      }}
                      className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-colors ${
                        currentStep.phase === j.phase && currentStep.kind !== "result"
                          ? "bg-elevated border-accent text-accent"
                          : "bg-subtle border-rim text-ink-muted hover:text-ink"
                      }`}
                    >
                      {phaseLabel(j.phase)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStepIdx(maxStep);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-colors ${
                      currentStep.kind === "result"
                        ? "bg-elevated border-accent text-accent"
                        : "bg-subtle border-rim text-ink-muted hover:text-ink"
                    }`}
                  >
                    Result
                  </button>
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx(0);
                  }}
                  disabled={stepIdx === 0}
                  className="w-9 h-9 rounded-lg bg-subtle hover:bg-elevated border border-rim text-ink disabled:opacity-35 flex items-center justify-center transition-colors"
                  title="Start"
                >
                  <IconSkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((prev) => Math.max(0, prev - 1));
                  }}
                  disabled={stepIdx === 0}
                  className="w-9 h-9 rounded-lg bg-subtle hover:bg-elevated border border-rim text-ink disabled:opacity-35 flex items-center justify-center transition-colors"
                  title="Previous action"
                >
                  <IconChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stepIdx >= maxStep) {
                      setStepIdx(0);
                      setPlaying(true);
                    } else {
                      setPlaying((v) => !v);
                    }
                  }}
                  className="h-9 px-4 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink font-semibold text-xs flex items-center gap-1.5 transition-colors"
                >
                  {playing ? <IconPause className="w-3.5 h-3.5" /> : <IconPlay className="w-3.5 h-3.5" />}
                  <span>{playing ? "Pause" : stepIdx >= maxStep ? "Replay" : "Play"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((prev) => Math.min(maxStep, prev + 1));
                  }}
                  disabled={stepIdx >= maxStep}
                  className="w-9 h-9 rounded-lg bg-subtle hover:bg-elevated border border-rim text-ink disabled:opacity-35 flex items-center justify-center transition-colors"
                  title="Next action"
                >
                  <IconChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx(maxStep);
                  }}
                  disabled={stepIdx >= maxStep}
                  className="w-9 h-9 rounded-lg bg-subtle hover:bg-elevated border border-rim text-ink disabled:opacity-35 flex items-center justify-center transition-colors"
                  title="End"
                >
                  <IconSkipForward className="w-4 h-4" />
                </button>
                <span className="ml-2 font-mono text-[11px] text-ink-dim tabular-nums">
                  {stepIdx}/{maxStep}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
