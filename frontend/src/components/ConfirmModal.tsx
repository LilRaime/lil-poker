import { useEffect } from "react";
import { IconAlert } from "./Icons";

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") onConfirm();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onCancel, onConfirm]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 backdrop-blur-sm animate-fade-in"
      onClick={onCancel}
    >
      <div
        className="bg-surface border border-rim-strong rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5">
          <IconAlert className="w-5 h-5 text-amber-400 flex-shrink-0" />
          <h2 className="text-base font-semibold text-ink">{title}</h2>
        </div>
        <p className="text-sm text-ink-muted leading-relaxed">{message}</p>
        <div className="flex gap-2 mt-1">
          <button
            type="button"
            onClick={onCancel}
            autoFocus
            className="flex-1 py-2.5 bg-subtle hover:bg-elevated border border-rim font-medium rounded-xl text-sm text-ink transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 font-semibold rounded-xl text-sm transition-colors text-white"
          >
            {confirmLabel}
          </button>
        </div>
        <p className="text-center font-mono text-[10px] text-ink-dim">
          Enter to confirm · Esc to cancel
        </p>
      </div>
    </div>
  );
}
