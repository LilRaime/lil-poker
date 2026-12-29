import React, { useState } from "react";
import { IconAlert, IconSpade } from "./Icons";

interface AuthProps {
  onAuthSuccess: (
    uuid: string,
    username: string,
    chips: number,
    isGuest?: boolean,
    guestPassword?: string
  ) => void;
}

export default function Auth({ onAuthSuccess }: AuthProps) {
  const [mode, setMode] = useState<"login" | "register" | "guest">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (trimmedUsername.length < 3) {
      setError("Username must be at least 3 characters long");
      return;
    }

    if (mode !== "guest") {
      if (password.length < 4) {
        setError("Password must be at least 4 characters long");
        return;
      }

      if (mode === "register" && password !== confirmPassword) {
        setError("Passwords do not match");
        return;
      }
    }

    setLoading(true);

    let endpoint = "/api/auth/login";
    const bodyData: Record<string, string> = { username: trimmedUsername };

    if (mode === "register") {
      endpoint = "/api/auth/register";
      bodyData.password = password;
    } else if (mode === "guest") {
      endpoint = "/api/auth/guest";
    } else {
      bodyData.password = password;
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }

      onAuthSuccess(
        data.uuid,
        data.username,
        data.chips ?? 10000,
        mode === "guest",
        data.password
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen rangeline-grid flex flex-col items-center justify-center p-4 relative">
      <div className="w-full max-w-md bg-surface border border-rim rounded-2xl p-7 sm:p-8 shadow-2xl animate-fade-in">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-10 h-10 rounded-xl bg-subtle border border-rim-strong flex items-center justify-center text-accent mb-3.5">
            <IconSpade className="w-5 h-5" />
          </div>
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-ink-muted mb-1">
            LIL-POKER
          </div>
          <h2 className="text-xl font-semibold text-ink">
            {mode === "login"
              ? "Sign in to play"
              : mode === "register"
                ? "Create account"
                : "Instant guest seat"}
          </h2>
          <p className="text-ink-muted text-xs mt-1">
            {mode === "login"
              ? "Real-time No-Limit Hold'em"
              : mode === "register"
                ? "Start with 10,000 chips & tracked stats"
                : "Enter a nickname to jump straight to a table"}
          </p>
        </div>

        <div className="grid grid-cols-3 bg-subtle p-1 rounded-xl mb-6 border border-rim gap-1">
          {(["login", "register", "guest"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
                setPassword("");
                setConfirmPassword("");
              }}
              className={`py-2 text-xs font-medium rounded-lg capitalize transition-colors ${
                mode === tab
                  ? "bg-elevated text-accent border border-rim-strong"
                  : "text-ink-muted hover:text-ink border border-transparent"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
            <IconAlert className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-[10px] uppercase tracking-widest text-ink-dim mb-1.5">
              Username
            </label>
            <input
              type="text"
              required
              maxLength={mode === "guest" ? 12 : 20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              className="w-full bg-subtle border border-rim focus:border-accent rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim transition-colors focus:outline-none"
            />
          </div>

          {mode !== "guest" && (
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-widest text-ink-dim mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-subtle border border-rim focus:border-accent rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim transition-colors focus:outline-none"
              />
            </div>
          )}

          {mode === "register" && (
            <div className="animate-fade-in">
              <label className="block font-mono text-[10px] uppercase tracking-widest text-ink-dim mb-1.5">
                Confirm Password
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-subtle border border-rim focus:border-accent rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder-ink-dim transition-colors focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 bg-accent hover:bg-accent-hover disabled:opacity-50 py-3 rounded-xl font-semibold text-sm transition-colors text-accent-ink flex justify-center items-center"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-accent-ink border-t-transparent rounded-full animate-spin" />
            ) : mode === "login" ? (
              "Login to Play"
            ) : mode === "register" ? (
              "Create Account"
            ) : (
              "Play as Guest"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
