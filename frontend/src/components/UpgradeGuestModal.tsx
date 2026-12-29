import { useEffect, useState } from "react";
import { pokerApi } from "../services/api";
import { IconAlert, IconUserPlus, IconX } from "./Icons";

interface UpgradeGuestModalProps {
  open: boolean;
  currentUsername: string;
  onClose: () => void;
  onUpgraded: (uuid: string, username: string, chips: number) => void;
}

function UpgradeGuestModalBody({
  currentUsername,
  onClose,
  onUpgraded,
}: Omit<UpgradeGuestModalProps, "open">) {
  const [username, setUsername] = useState(currentUsername);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = username.trim();
    if (trimmed.length < 3 || trimmed.length > 20) {
      setError("Username must be 3-20 characters");
      return;
    }
    if (password.length < 4 || password.length > 72) {
      setError("Password must be 4-72 characters");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await pokerApi.upgradeGuest(trimmed, password);
      onUpgraded(res.uuid, res.username, res.chips);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to upgrade account");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-canvas/85 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-surface border border-rim-strong rounded-2xl shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-subtle border border-rim-strong flex items-center justify-center text-accent">
              <IconUserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-mono text-xs uppercase tracking-widest text-ink font-semibold">
                Save Guest Account
              </h2>
              <p className="text-[11px] text-ink-muted">Keep chips and hand history</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-subtle hover:bg-elevated border border-rim text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
          >
            <IconX className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs px-3 py-2.5 rounded-xl flex items-center gap-2">
            <IconAlert className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
              Username
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={4}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="At least 4 characters"
              className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-ink-dim block mb-1.5">
              Confirm Password
            </label>
            <input
              type="password"
              required
              minLength={4}
              maxLength={72}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Repeat password"
              className="w-full bg-subtle border border-rim rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-ink font-semibold py-2.5 rounded-xl text-sm transition-colors"
          >
            {busy ? "Saving..." : "Save Account"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function UpgradeGuestModal(props: UpgradeGuestModalProps) {
  if (!props.open) return null;
  return (
    <UpgradeGuestModalBody
      currentUsername={props.currentUsername}
      onClose={props.onClose}
      onUpgraded={props.onUpgraded}
    />
  );
}
