import { useState, useRef, useEffect, useMemo } from "react";
import { ChatMessage, HandHistoryEntry } from "../types";
import { getPlayerColor } from "../utils/playerColors";
import Card from "./Card";
import { IconEye, IconX } from "./Icons";

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
}

const QUICK_REACTIONS = ["👍", "🔥", "😂", "😮", "👏"];

interface ChatPanelProps {
  chatMessages: ChatMessage[];
  playerId: string;
  onSendMessage: (text: string) => void;
  onSendReaction?: (emoji: string) => void;
  handHistory?: HandHistoryEntry[];
  observers?: string[];
  onClose?: () => void;
}

export default function ChatPanel({
  chatMessages,
  playerId,
  onSendMessage,
  onSendReaction,
  handHistory = [],
  observers = [],
  onClose,
}: ChatPanelProps) {
  const [inputText, setInputText] = useState("");
  const [activeTab, setActiveTab] = useState<"chat" | "logs" | "history">("chat");
  const [unreadChat, setUnreadChat] = useState(0);
  const [unreadLogs, setUnreadLogs] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastMsgRef = useRef<number>(0);

  const filteredMessages = useMemo(() => {
    return chatMessages.filter((msg) => {
      if (activeTab === "chat") {
        return !msg.system;
      }
      return msg.system;
    });
  }, [chatMessages, activeTab]);

  const handleTabChange = (tab: "chat" | "logs" | "history") => {
    setActiveTab(tab);
    if (tab === "chat") setUnreadChat(0);
    if (tab === "logs") setUnreadLogs(0);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (text) {
      onSendMessage(text);
      setInputText("");
      handleTabChange("chat");
    }
  };

  useEffect(() => {
    if (chatMessages.length === 0) return;
    const newMessages = chatMessages.filter((msg) => msg.time > lastMsgRef.current);
    if (newMessages.length === 0) return;

    const timerId = setTimeout(() => {
      let addChat = 0;
      let addLogs = 0;
      newMessages.forEach((msg) => {
        if (msg.system) {
          if (activeTab !== "logs") addLogs++;
        } else {
          if (activeTab !== "chat") addChat++;
        }
      });
      if (addChat > 0) setUnreadChat((prev) => prev + addChat);
      if (addLogs > 0) setUnreadLogs((prev) => prev + addLogs);
    }, 0);

    lastMsgRef.current = Math.max(...chatMessages.map((m) => m.time));
    return () => clearTimeout(timerId);
  }, [chatMessages, activeTab]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (isAtBottom || activeTab === "history") {
      const id = setTimeout(() => {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      }, 50);
      return () => clearTimeout(id);
    }
    return;
  }, [filteredMessages.length, activeTab]);

  return (
    <div className="flex flex-col bg-surface border-l border-rim h-full w-full overflow-hidden">
      <div className="border-b border-rim bg-subtle flex flex-col">
        <div className="px-4 py-3 flex items-center justify-between border-b border-rim">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs uppercase tracking-widest text-ink font-medium">
              Table Activity
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-accent" />
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-surface hover:bg-elevated border border-rim text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
              aria-label="Close activity drawer"
            >
              <IconX className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {observers.length > 0 && (
          <div className="px-4 py-1.5 bg-surface/60 border-b border-rim text-[11px] text-ink-muted flex items-center gap-1.5">
            <IconEye className="w-3.5 h-3.5 text-ink-dim flex-shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-dim flex-shrink-0">
              Observers ({observers.length}):
            </span>
            <span className="truncate text-ink" title={observers.join(", ")}>
              {observers.join(", ")}
            </span>
          </div>
        )}

        <div className="grid grid-cols-3 px-2 pt-1 gap-1">
          <button
            type="button"
            onClick={() => handleTabChange("chat")}
            className={`py-2 text-xs font-medium transition-colors border-b-2 relative ${
              activeTab === "chat"
                ? "border-accent text-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Chat
            {unreadChat > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 bg-accent text-accent-ink font-mono text-[9px] font-semibold rounded-full">
                {unreadChat}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("logs")}
            className={`py-2 text-xs font-medium transition-colors border-b-2 relative ${
              activeTab === "logs"
                ? "border-accent text-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Logs
            {unreadLogs > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 bg-accent text-accent-ink font-mono text-[9px] font-semibold rounded-full">
                {unreadLogs}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("history")}
            className={`py-2 text-xs font-medium transition-colors border-b-2 ${
              activeTab === "history"
                ? "border-accent text-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            History
          </button>
        </div>
      </div>

      {activeTab === "history" ? (
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {handHistory.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-xs text-ink-dim font-mono p-4">
              No hands played yet in this session.
            </div>
          ) : (
            handHistory.map((hand, idx) => (
              <div
                key={`history-${hand.hand_num}-${idx}`}
                className="bg-subtle border border-rim rounded-xl p-3 flex flex-col space-y-2 animate-slide-up"
              >
                <div className="flex justify-between items-center font-mono text-[10px] tracking-wider text-ink-muted uppercase border-b border-rim pb-1.5">
                  <span>Hand #{hand.hand_num}</span>
                  <span className="text-accent">Showdown</span>
                </div>
                {hand.board && hand.board.length > 0 && (
                  <div className="flex items-center gap-1.5 py-0.5">
                    <span className="font-mono text-[10px] text-ink-dim uppercase mr-1">Board</span>
                    <div className="flex gap-1 scale-75 origin-left">
                      {hand.board.map((c, i) => (
                        <Card key={i} cardStr={c} className="w-8 h-12" />
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-1 border-t border-rim pt-1.5">
                  {hand.winners.map((winner, widx) => (
                    <div key={widx} className="text-xs text-ink-muted leading-tight flex items-center justify-between gap-2">
                      <span className="truncate">
                        <span className="font-medium text-ink">{winner.player_name}</span>
                        {winner.hand_rank && (
                          <span className="text-ink-dim ml-1.5 text-[11px]">({winner.hand_rank})</span>
                        )}
                      </span>
                      <span className="font-mono text-accent font-medium tabular-nums flex-shrink-0">
                        +{winner.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {filteredMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-xs text-ink-dim font-mono p-4">
              {activeTab === "chat" ? "Chat is empty. Say hello." : "No game actions logged yet."}
            </div>
          ) : (
            filteredMessages.map((msg, idx) => {
              if (msg.system) {
                return (
                  <div
                    key={`sys-${msg.time}-${idx}`}
                    className="text-xs text-ink-muted leading-snug flex items-start gap-2 animate-slide-up"
                  >
                    <span className="font-mono text-[10px] text-ink-dim select-none mt-0.5 tabular-nums">
                      {formatTime(msg.time)}
                    </span>
                    <span>{msg.text}</span>
                  </div>
                );
              }

              const isMe = msg.player_id === playerId;
              return (
                <div
                  key={`chat-${msg.time}-${idx}`}
                  className={`text-xs leading-snug p-1.5 rounded-lg animate-slide-up ${
                    isMe ? "bg-accent/10 border-l-2 border-accent pl-2" : ""
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-[10px] text-ink-dim select-none tabular-nums">
                      {formatTime(msg.time)}
                    </span>
                    <span
                      className={`font-semibold ${
                        msg.player_id
                          ? getPlayerColor(msg.player_id).text
                          : msg.player_name === "Observer"
                            ? "text-ink-muted"
                            : "text-accent"
                      }`}
                    >
                      {isMe ? "You" : msg.player_name}:
                    </span>
                    <span className="text-ink break-words">{msg.text}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {onSendReaction && (
        <div className="bg-subtle px-2.5 pt-2 flex items-center justify-between gap-1 border-t border-rim">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              className="flex-1 py-1 rounded-lg bg-surface hover:bg-elevated border border-rim text-sm transition-colors active:scale-95"
              title={`React ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSend} className="bg-subtle p-2.5 border-t border-rim flex gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={
            activeTab === "logs" || activeTab === "history"
              ? "Message table (switches to Chat)..."
              : "Message table..."
          }
          maxLength={100}
          className="flex-1 bg-surface border border-rim focus:border-accent rounded-lg px-3 py-2 text-xs sm:text-sm text-ink placeholder-ink-dim focus:outline-none transition-colors"
        />
        <button
          type="submit"
          disabled={!inputText.trim()}
          className="bg-accent hover:bg-accent-hover disabled:opacity-35 font-semibold px-3.5 py-2 rounded-lg text-xs text-accent-ink transition-colors"
        >
          Send
        </button>
      </form>
    </div>
  );
}
