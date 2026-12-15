import { useState } from "react";
import { IconAlert, IconArrowLeft, IconLock } from "./Icons";

interface RoomPasswordGateProps {
  roomId: string;
  roomName: string;
  onUnlock: (password: string) => Promise<void>;
  onCancel: () => void;
}

export default function RoomPasswordGate({ roomId, roomName, onUnlock, onCancel }: RoomPasswordGateProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onUnlock(password);
    } catch (err: any) {
      setError(err.message || "Failed to unlock room");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen rangeline-grid flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-surface border border-rim-strong rounded-2xl p-6 space-y-4 animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-subtle border border-rim-strong flex items-center justify-center text-accent">
            <IconLock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink truncate">{roomName || "Private table"}</div>
            <div className="font-mono text-[11px] text-ink-dim">#{roomId} · password required</div>
          </div>
        </div>

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs px-3 py-2.5 rounded-xl flex items-center gap-2">
            <IconAlert className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Room password"
            maxLength={72}
            autoFocus
            autoComplete="off"
            className="w-full bg-subtle border border-rim rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
          />
          <button
            type="submit"
            disabled={!password || busy}
            className="w-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-ink font-semibold py-2.5 rounded-xl text-sm transition-colors"
          >
            {busy ? "Joining..." : "Join"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full flex items-center justify-center gap-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
          >
            <IconArrowLeft className="w-3.5 h-3.5" />
            Back to lobby
          </button>
        </form>
      </div>
    </div>
  );
}
