import { useState } from "react";
import { WinnerStatus } from "../types";
import Card from "./Card";

interface WinnersOverlayProps {
  lastWinners: WinnerStatus[];
  onStartGame: () => void;
  onResetGame: () => void;
  isCreator: boolean;
}

export default function WinnersOverlay({
  lastWinners,
  onStartGame,
  onResetGame,
  isCreator,
}: WinnersOverlayProps) {
  const [isMinimized, setIsMinimized] = useState(true);

  if (isMinimized) {
    return (
      <div className="fixed bottom-16 sm:bottom-6 left-3 right-3 sm:left-6 sm:right-auto sm:w-84 z-50 glass-panel-heavy p-3 sm:p-4 rounded-2xl shadow-2xl border border-amber-400/40 flex flex-col space-y-2 sm:space-y-3 animate-slide-up overflow-hidden backdrop-blur-xl">
        <div className="flex justify-between items-center border-b border-white/10 pb-2">
          <span className="flex items-center space-x-1.5 text-amber-300 font-black text-xs uppercase tracking-wider">
            <span>🏆</span> <span>Hand Winner</span>
          </span>
          <button
            onClick={() => setIsMinimized(false)}
            className="text-[10px] sm:text-xs px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-colors font-bold uppercase tracking-wider"
          >
            🔍 Maximize
          </button>
        </div>

        <div className="flex flex-col space-y-2">
          {lastWinners.map((winner, idx) => (
            <div key={idx} className="text-xs text-slate-200 font-extrabold flex flex-col border-b border-white/5 last:border-b-0 pb-1.5 last:pb-0">
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-1.5 font-bold">
                  <span>👑</span> <span>{winner.player_name}</span>
                </span>
                <span className="text-amber-400 font-mono font-black">+{winner.amount.toLocaleString()} 🪙</span>
              </div>
              {winner.hand_rank && (
                <span className="text-[10px] text-purple-300 font-semibold mt-0.5">
                  Hand: {winner.hand_rank}
                </span>
              )}
            </div>
          ))}
        </div>

        {isCreator ? (
          <button
            onClick={onStartGame}
            className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black rounded-xl text-xs shadow-lg hover:shadow-amber-500/20 transition-all uppercase tracking-wider active:scale-[0.98]"
          >
            Start Next Deal
          </button>
        ) : (
          <div className="w-full py-2 px-3 bg-slate-950/60 rounded-xl border border-white/5 flex items-center justify-center gap-2">
            <span className="animate-pulse text-amber-400 text-[10px]">●</span>
            <span className="text-[10px] text-slate-400 font-semibold">Waiting for next deal...</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="w-full max-w-md bg-slate-900/95 border border-amber-500/30 rounded-2xl shadow-2xl p-5 sm:p-7 flex flex-col items-center relative overflow-hidden animate-slide-up">
        <button
          onClick={() => setIsMinimized(true)}
          className="absolute top-4 right-4 text-[10px] font-extrabold text-slate-300 hover:text-white transition-colors bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg border border-white/10 z-10"
          title="Minimize overlay to see opponents' cards on the table"
        >
          👁️ View Table
        </button>

        <div className="absolute -top-12 -right-12 w-36 h-36 bg-amber-500/15 blur-3xl rounded-full pointer-events-none" />
        <div className="text-4xl mb-2 animate-bounce">🏆</div>
        <h3 className="text-xl font-black tracking-wide text-amber-300 uppercase">
          Hand Winner!
        </h3>

        <div className="w-full space-y-3 mt-4">
          {lastWinners.map((winner, idx) => (
            <div
              key={idx}
              className="bg-slate-950/80 border border-white/10 rounded-xl p-4 flex flex-col items-center shadow-inner"
            >
              <div className="font-extrabold text-slate-100 text-base text-center flex items-center gap-1.5">
                <span>👑</span>
                <span>{winner.player_name}</span>
                <span className="text-amber-400 font-mono font-black">
                  (+{winner.amount.toLocaleString()} 🪙)
                </span>
              </div>

              {winner.hand_rank && (
                <div className="text-xs text-purple-300 font-bold mt-1 bg-purple-950/40 border border-purple-500/20 px-2.5 py-0.5 rounded-full">
                  ⭐️ {winner.hand_rank}
                </div>
              )}

              {winner.hand_cards && winner.hand_cards.length > 0 && (
                <div className="flex space-x-1.5 mt-3">
                  {winner.hand_cards.map((card, cardIdx) => (
                    <Card key={cardIdx} cardStr={card} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {isCreator ? (
          <div className="flex gap-2.5 w-full mt-6">
            <button
              onClick={onStartGame}
              className="flex-1 py-3 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black rounded-xl text-sm shadow-xl hover:shadow-amber-500/25 transition-all active:scale-[0.98] uppercase tracking-wider"
            >
              Start New Deal
            </button>
            <button
              onClick={onResetGame}
              className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 font-bold rounded-xl text-sm border border-white/10 text-slate-200 transition-colors"
            >
              Reset Table
            </button>
          </div>
        ) : (
          <div className="w-full mt-6 py-3.5 px-4 bg-slate-950/60 rounded-xl border border-white/5 flex items-center justify-center gap-2">
            <span className="animate-pulse text-amber-400 text-base">●</span>
            <span className="text-xs text-slate-400 font-semibold">Waiting for host to start next deal...</span>
          </div>
        )}
      </div>
    </div>
  );
}
