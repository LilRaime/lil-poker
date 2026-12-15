import { useState, useEffect, useCallback } from "react";
import { RoomInfo } from "../types";
import { pokerApi } from "../services/api";
import {
  IconAlert,
  IconChart,
  IconCoins,
  IconHash,
  IconLock,
  IconLogOut,
  IconPlus,
  IconSpade,
  IconTrophy,
  IconUsers,
} from "./Icons";

interface RoomBrowserProps {
  playerId: string;
  playerName: string;
  playerChips: number;
  onJoinRoom: (roomId: string, creatorId?: string) => void;
  onLogout: () => void;
  onOpenDashboard: () => void;
}

export default function RoomBrowser({
  playerId,
  playerName,
  playerChips,
  onJoinRoom,
  onLogout,
  onOpenDashboard,
}: RoomBrowserProps) {
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [smallBlind, setSmallBlind] = useState(50);
  const [bigBlind, setBigBlind] = useState(100);
  const [creating, setCreating] = useState(false);
  const [blindEscalationMins, setBlindEscalationMins] = useState(5);
  const [chipMode, setChipMode] = useState<"tournament" | "persistent">("tournament");
  const [startingChips, setStartingChips] = useState(10000);
  const [roomPassword, setRoomPassword] = useState("");

  const [passwordPrompt, setPasswordPrompt] = useState<{ id: string; name: string; creatorId?: string } | null>(null);
  const [promptPassword, setPromptPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const [joinCode, setJoinCode] = useState("");
  const [showJoinCode, setShowJoinCode] = useState(false);

  const fetchRooms = useCallback(async () => {
    try {
      const data = await pokerApi.listRooms();
      setRooms(data);
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    pokerApi
      .listRooms()
      .then((data) => {
        if (!ignore) {
          setRooms(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!ignore) setLoading(false);
      });

    const interval = setInterval(fetchRooms, 4000);
    return () => {
      ignore = true;
      clearInterval(interval);
    };
  }, [fetchRooms]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (bigBlind < smallBlind) {
      setErrorMsg("Big blind must be greater than or equal to small blind");
      return;
    }
    if (roomPassword && (roomPassword.length < 4 || roomPassword.length > 72)) {
      setErrorMsg("Room password must be 4-72 characters");
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      const room = await pokerApi.createRoom(
        roomName || `${playerName}'s Table`,
        smallBlind,
        bigBlind,
        blindEscalationMins,
        chipMode === "tournament" ? startingChips : 0,
        roomPassword
      );
      onJoinRoom(room.id, room.creator_id);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to create room");
      setCreating(false);
    }
  };

  const requestJoin = (target: { id: string; name?: string; creatorId?: string; hasPassword?: boolean }) => {
    if (target.hasPassword && target.creatorId !== playerId) {
      setPasswordPrompt({ id: target.id, name: target.name ?? target.id, creatorId: target.creatorId });
      setPromptPassword("");
      setErrorMsg(null);
      return;
    }
    onJoinRoom(target.id, target.creatorId);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordPrompt || unlocking) return;
    setUnlocking(true);
    setErrorMsg(null);
    try {
      await pokerApi.unlockRoom(passwordPrompt.id, promptPassword);
      const { id, creatorId } = passwordPrompt;
      setPasswordPrompt(null);
      setPromptPassword("");
      onJoinRoom(id, creatorId);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to unlock room");
    } finally {
      setUnlocking(false);
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    const known = rooms.find((r) => r.id === code);
    requestJoin({
      id: code,
      name: known?.name,
      creatorId: known?.creator_id,
      hasPassword: known?.has_password,
    });
  };

  return (
    <div className="min-h-screen rangeline-grid flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-3xl flex flex-wrap items-center justify-between gap-4 mb-7 pb-4 border-b border-rim">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-surface border border-rim-strong flex items-center justify-center text-accent">
            <IconSpade className="w-4 h-4" />
          </div>
          <div>
            <div className="font-mono text-sm font-semibold text-ink tracking-wider uppercase leading-none">
              LIL-POKER
            </div>
            <div className="font-mono text-[11px] text-ink-dim mt-1">Table Directory</div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="text-right mr-1">
            <div className="text-xs font-medium text-ink leading-tight">{playerName}</div>
            <div className="font-mono text-[11px] text-accent tabular-nums">
              {playerChips.toLocaleString()} chips
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenDashboard}
            className="h-8 px-2.5 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Player Analytics"
          >
            <IconChart className="w-3.5 h-3.5 text-accent" />
            <span className="hidden sm:inline">Stats</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="h-8 px-2.5 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-rose-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Logout"
          >
            <IconLogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>

      <div className="w-full max-w-3xl space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setShowJoinCode(false);
              setErrorMsg(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-medium text-sm transition-colors border ${
              showCreate
                ? "bg-accent/15 border-accent/50 text-accent"
                : "bg-surface border-rim text-ink hover:border-rim-strong"
            }`}
          >
            <IconPlus className="w-4 h-4" />
            <span>Create Room</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowJoinCode((v) => !v);
              setShowCreate(false);
              setErrorMsg(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-medium text-sm transition-colors border ${
              showJoinCode
                ? "bg-accent/15 border-accent/50 text-accent"
                : "bg-surface border-rim text-ink hover:border-rim-strong"
            }`}
          >
            <IconHash className="w-4 h-4" />
            <span>Join by Code</span>
          </button>
        </div>

        {errorMsg && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs px-4 py-3 rounded-xl flex items-center gap-2">
            <IconAlert className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {passwordPrompt && (
          <div className="bg-surface border border-rim-strong rounded-2xl p-5 space-y-3 animate-fade-in">
            <h3 className="font-mono text-xs uppercase tracking-widest text-ink-muted flex items-center gap-2">
              <IconLock className="w-3.5 h-3.5 text-accent" />
              Private table · {passwordPrompt.name}
            </h3>
            <form onSubmit={handleUnlock} className="flex gap-2.5">
              <input
                type="password"
                value={promptPassword}
                onChange={(e) => setPromptPassword(e.target.value)}
                placeholder="Room password"
                maxLength={72}
                autoFocus
                autoComplete="off"
                className="flex-1 bg-subtle border border-rim rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
              />
              <button
                type="submit"
                disabled={!promptPassword || unlocking}
                className="bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-ink font-semibold px-5 py-2.5 rounded-xl text-sm transition-colors"
              >
                {unlocking ? "..." : "Join"}
              </button>
              <button
                type="button"
                onClick={() => setPasswordPrompt(null)}
                className="bg-subtle hover:bg-elevated text-ink-muted border border-rim px-4 py-2.5 rounded-xl text-sm transition-colors"
              >
                Cancel
              </button>
            </form>
          </div>
        )}

        {showCreate && (
          <div className="bg-surface border border-rim-strong rounded-2xl p-5 space-y-4 animate-fade-in">
            <h3 className="font-mono text-xs uppercase tracking-widest text-ink-muted">
              New Table Configuration
            </h3>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                  Room Name
                </label>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={`${playerName}'s Table`}
                  maxLength={40}
                  className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                    Small Blind
                  </label>
                  <input
                    type="number"
                    value={smallBlind}
                    min={1}
                    onChange={(e) => setSmallBlind(Number(e.target.value))}
                    className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 font-mono text-sm text-ink focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                    Big Blind
                  </label>
                  <input
                    type="number"
                    value={bigBlind}
                    min={1}
                    onChange={(e) => setBigBlind(Number(e.target.value))}
                    className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 font-mono text-sm text-ink focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                  Blind Escalation
                </label>
                <select
                  value={blindEscalationMins}
                  onChange={(e) => setBlindEscalationMins(Number(e.target.value))}
                  className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent transition-colors"
                >
                  <option value={5}>Every 5 Minutes (Default)</option>
                  <option value={10}>Every 10 Minutes</option>
                  <option value={15}>Every 15 Minutes</option>
                  <option value={0}>Never (Static Blinds)</option>
                </select>
              </div>

              <div>
                <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                  Chip Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setChipMode("tournament")}
                    className={`py-2.5 px-3.5 rounded-xl text-xs border transition-colors text-left ${
                      chipMode === "tournament"
                        ? "bg-accent/10 border-accent/50 text-ink"
                        : "bg-subtle border-rim text-ink-muted hover:border-rim-strong"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <IconTrophy className="w-3.5 h-3.5 text-accent" />
                      <span>Tournament</span>
                    </div>
                    <div className="text-[11px] text-ink-dim mt-1">Fixed starting stack</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChipMode("persistent")}
                    className={`py-2.5 px-3.5 rounded-xl text-xs border transition-colors text-left ${
                      chipMode === "persistent"
                        ? "bg-accent/10 border-accent/50 text-ink"
                        : "bg-subtle border-rim text-ink-muted hover:border-rim-strong"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <IconCoins className="w-3.5 h-3.5 text-accent" />
                      <span>Cash / Persistent</span>
                    </div>
                    <div className="text-[11px] text-ink-dim mt-1">Use account balance</div>
                  </button>
                </div>
              </div>

              {chipMode === "tournament" && (
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                    Starting Chips
                  </label>
                  <input
                    type="number"
                    value={startingChips}
                    min={100}
                    step={100}
                    onChange={(e) => setStartingChips(Number(e.target.value))}
                    className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 font-mono text-sm text-ink focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
              )}

              <div>
                <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
                  Room Password <span className="normal-case tracking-normal">(optional)</span>
                </label>
                <input
                  type="password"
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="Leave empty for a public room"
                  maxLength={72}
                  autoComplete="new-password"
                  className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-ink font-semibold py-2.5 rounded-xl text-sm transition-colors"
              >
                {creating ? "Creating..." : "Create & Join Room"}
              </button>
            </form>
          </div>
        )}

        {showJoinCode && (
          <div className="bg-surface border border-rim-strong rounded-2xl p-5 space-y-3 animate-fade-in">
            <h3 className="font-mono text-xs uppercase tracking-widest text-ink-muted">
              Enter Room Code
            </h3>
            <form onSubmit={handleJoinByCode} className="flex gap-2.5">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABCD12"
                maxLength={8}
                className="flex-1 bg-subtle border border-rim rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors font-mono tracking-widest uppercase"
              />
              <button
                type="submit"
                disabled={!joinCode.trim()}
                className="bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-ink font-semibold px-5 py-2.5 rounded-xl text-sm transition-colors"
              >
                Join
              </button>
            </form>
          </div>
        )}

        <div className="bg-surface border border-rim rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-rim bg-subtle flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
              Active Tables
            </span>
            <span className="font-mono text-[11px] text-ink-dim tabular-nums">
              {loading ? "Loading..." : `${rooms.length} table${rooms.length !== 1 ? "s" : ""}`}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-14 font-mono text-xs text-ink-dim">
              Loading rooms...
            </div>
          ) : rooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center px-6">
              <IconSpade className="w-6 h-6 text-ink-dim mb-2.5 opacity-40" />
              <div className="text-sm font-medium text-ink">No active tables</div>
              <div className="text-xs text-ink-muted mt-0.5">
                Create a room above to start a session
              </div>
            </div>
          ) : (
            <div className="divide-y divide-rim/70">
              {rooms.map((room) => {
                const isLive = room.phase !== "Waiting";
                return (
                  <div
                    key={room.id}
                    className="flex items-center justify-between px-5 py-3.5 hover:bg-elevated/60 transition-colors group cursor-pointer"
                    onClick={() => requestJoin({ id: room.id, name: room.name, creatorId: room.creator_id, hasPassword: room.has_password })}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                            isLive ? "bg-accent" : "bg-ink-dim"
                          }`}
                        />
                        <span className="text-ink font-medium text-sm truncate">{room.name}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap font-mono text-[11px] text-ink-muted">
                        <span className="text-ink-dim">#{room.id}</span>
                        {room.has_password && (
                          <span className="inline-flex items-center text-accent" title="Password protected">
                            <IconLock className="w-3 h-3" />
                          </span>
                        )}
                        <span>·</span>
                        <span className="tabular-nums">
                          {room.small_blind}/{room.big_blind}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <IconUsers className="w-3 h-3" />
                          {room.player_count}/{room.max_players}
                        </span>
                        <span>·</span>
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-rim bg-subtle">
                          {room.starting_chips > 0 ? "Tournament" : "Cash"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${
                          isLive
                            ? "bg-accent/10 text-accent border-accent/30"
                            : "bg-subtle text-ink-muted border-rim"
                        }`}
                      >
                        {isLive ? "Live" : "Waiting"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          requestJoin({ id: room.id, name: room.name, creatorId: room.creator_id, hasPassword: room.has_password });
                        }}
                        className="bg-subtle hover:bg-accent text-ink hover:text-accent-ink font-mono text-xs px-3 py-1.5 rounded-lg border border-rim-strong hover:border-accent transition-colors opacity-100 md:opacity-0 md:group-hover:opacity-100"
                      >
                        Join →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-center font-mono text-[11px] text-ink-dim">
          Empty rooms expire automatically after 2 hours
        </p>
      </div>
    </div>
  );
}
