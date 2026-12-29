import { useEffect, useMemo, useRef, useState, useCallback } from "react";

import Lobby from "./components/Lobby";
import ActionPanel from "./components/ActionPanel";
import WinnersOverlay from "./components/WinnersOverlay";
import Auth from "./components/Auth";
import Header from "./components/Header";
import PokerTable from "./components/PokerTable";
import SitOutBanner from "./components/SitOutBanner";
import WaitingPanel from "./components/WaitingPanel";
import ChatPanel from "./components/ChatPanel";
import RoomBrowser from "./components/RoomBrowser";
import RoomPasswordGate from "./components/RoomPasswordGate";
import DashboardModal from "./components/DashboardModal";
import UpgradeGuestModal from "./components/UpgradeGuestModal";
import ConfirmModal from "./components/ConfirmModal";
import TournamentFinishModal from "./components/TournamentFinishModal";
import { IconAlert } from "./components/Icons";
import { usePokerSocket } from "./hooks/usePokerSocket";
import { useAuth } from "./hooks/useAuth";
import { useGameActions } from "./hooks/useGameActions";
import type { UseGameActionsReturn } from "./hooks/useGameActions";
import { useRoom } from "./hooks/useRoom";
import { useRoomAccess } from "./hooks/useRoomAccess";
import { useTheme } from "./hooks/useTheme";
import { DisplayUnit, formatAmount } from "./utils/formatChips";

export default function App() {
  const { feltTheme, setFeltTheme } = useTheme();
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [upgradeGuestOpen, setUpgradeGuestOpen] = useState(false);
  const [closeRoomConfirmOpen, setCloseRoomConfirmOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [lastSeenChatTime, setLastSeenChatTime] = useState(0);
  const manualLobbyRef = useRef(false);
  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>(() =>
    localStorage.getItem("poker_display_unit") === "bb" ? "bb" : "chips"
  );

  const toggleDisplayUnit = useCallback(() => {
    setDisplayUnit((prev) => {
      const next: DisplayUnit = prev === "chips" ? "bb" : "chips";
      localStorage.setItem("poker_display_unit", next);
      return next;
    });
  }, []);

  const {
    playerId,
    playerName,
    playerChips,
    isGuest,
    activeRoom,
    setActiveRoom,
    updateChips,
    handleAuthSuccess,
    handleGuestUpgraded,
    handleClearAuth,
  } = useAuth();

  const { currentRoomId, currentRoomCreatorId, enterRoom, leaveRoom, setRoomCreatorId } = useRoom();

  const { status: accessStatus, roomName: accessRoomName, unlock: unlockRoom } = useRoomAccess(
    playerId,
    currentRoomId
  );
  const roomAccessible = accessStatus === "granted";

  const { gameState, setGameState, errorMessage, setErrorMessage, connectionState, sendMessage, sendReaction } =
    usePokerSocket(playerId, roomAccessible ? (currentRoomId ?? "") : "", leaveRoom);

  useEffect(() => {
    if (accessStatus === "not_found" && currentRoomId) {
      leaveRoom();
      setActiveRoom(null);
      setGameState(null);
      setErrorMessage("Room no longer exists. Returned to lobby.");
    }
  }, [accessStatus, currentRoomId, leaveRoom, setActiveRoom, setGameState, setErrorMessage]);

  useEffect(() => {
    if (playerId && !currentRoomId && activeRoom && !manualLobbyRef.current) {
      enterRoom(activeRoom.id, activeRoom.creator_id);
    }
  }, [playerId, currentRoomId, activeRoom, enterRoom]);

  useEffect(() => {
    if (gameState?.creator_id && gameState.creator_id !== currentRoomCreatorId) {
      setRoomCreatorId(gameState.creator_id);
    }
  }, [gameState?.creator_id, currentRoomCreatorId, setRoomCreatorId]);

  const [autoRebuy, setAutoRebuy] = useState(() => {
    return localStorage.getItem("auto_rebuy") === "true";
  });

  useEffect(() => {
    localStorage.setItem("auto_rebuy", String(autoRebuy));
  }, [autoRebuy]);

  const rebuyingRef = useRef(false);

  const handleFullLeave = () => {
    manualLobbyRef.current = false;
    leaveRoom();
    setGameState(null);
    handleClearAuth();
  };

  useEffect(() => {
    if (!playerId) {
      leaveRoom();
      setGameState(null);
    }
  }, [playerId, leaveRoom, setGameState]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (gameState?.phase === "Closed") {
      setErrorMessage("The host has closed the room. Returning to lobby...");
      timer = setTimeout(() => {
        leaveRoom();
        setGameState(null);
      }, 3000);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [gameState?.phase, leaveRoom, setGameState, setErrorMessage]);

  useEffect(() => {
    if (errorMessage === "collision") {
      setErrorMessage("Disconnected: You have opened this game in another tab/device.");
      manualLobbyRef.current = true;
      leaveRoom();
      setGameState(null);
    }
  }, [errorMessage, leaveRoom, setGameState, setErrorMessage]);

  useEffect(() => {
    if (errorMessage) {
      const timer = setTimeout(() => setErrorMessage(null), 5000);
      return () => clearTimeout(timer);
    }
    return;
  }, [errorMessage, setErrorMessage]);

  const hero = (gameState?.players ?? []).find((p) => p.id === playerId);

  useEffect(() => {
    if (hero) updateChips(hero.chips);
  }, [hero, updateChips]);

  const {
    handleLeave,
    handleJoin,
    handleRebuy,
    handleStartGame,
    handleResetGame,
    handleAction,
    handleSitToggle,
    handleSitInDirect,
    handleRebuyAndSitIn,
    handleStandUp,
    handleAddBot,
    handleSetBlinds,
    handleShowCardsToggle,
    handleSetAutoDeal,
    handleSetRoomPassword,
    handleCloseRoom,
    handleRabbitHunt,
    handleRematch,
    handleTransferHost,
    handleRunItTwiceVote,
  } = useGameActions({
    playerId,
    roomId: roomAccessible ? (currentRoomId ?? "") : "",
    hero,
    setGameState,
    setErrorMessage,
    updateChips,
    handleClearAuth: handleFullLeave,
  }) satisfies UseGameActionsReturn;

  useEffect(() => {
    if (autoRebuy && hero && hero.chips === 0 && hero.sitting_out && !rebuyingRef.current) {
      rebuyingRef.current = true;
      handleRebuyAndSitIn().finally(() => {
        rebuyingRef.current = false;
      });
    }
  }, [autoRebuy, hero, handleRebuyAndSitIn]);

  const isShowdown = !!(gameState?.phase === "Waiting" && gameState?.last_winners?.length);

  const lastWinners = gameState?.last_winners;
  const winningCards = useMemo(() => {
    if (!isShowdown || !lastWinners) return [];
    return lastWinners.flatMap((w) => w.hand_cards ?? []);
  }, [isShowdown, lastWinners]);

  const unreadChatCount = useMemo(() => {
    if (chatOpen) return 0;
    const msgs = gameState?.chat_messages ?? [];
    return msgs.filter((m) => !m.system && m.time > lastSeenChatTime).length;
  }, [chatOpen, gameState?.chat_messages, lastSeenChatTime]);

  const handleToggleChat = () => {
    const msgs = gameState?.chat_messages ?? [];
    if (msgs.length > 0) {
      setLastSeenChatTime(Math.max(...msgs.map((m) => m.time)));
    }
    setChatOpen((prev) => !prev);
  };

  if (!playerId) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  if (!currentRoomId) {
    return (
      <>
        <RoomBrowser
          playerId={playerId}
          playerName={playerName}
          playerChips={playerChips}
          isGuest={isGuest}
          activeRoom={activeRoom}
          onJoinRoom={(roomId, creatorId) => {
            manualLobbyRef.current = false;
            enterRoom(roomId, creatorId);
          }}
          onLogout={handleFullLeave}
          onOpenDashboard={() => setDashboardOpen(true)}
          onOpenUpgradeGuest={() => setUpgradeGuestOpen(true)}
        />
        <DashboardModal open={dashboardOpen} onClose={() => setDashboardOpen(false)} />
        <UpgradeGuestModal
          open={upgradeGuestOpen}
          currentUsername={playerName}
          onClose={() => setUpgradeGuestOpen(false)}
          onUpgraded={handleGuestUpgraded}
        />
      </>
    );
  }

  if (accessStatus === "locked") {
    return (
      <RoomPasswordGate
        roomId={currentRoomId}
        roomName={accessRoomName}
        onUnlock={unlockRoom}
        onCancel={leaveRoom}
      />
    );
  }

  return (
    <div className="flex flex-col min-h-dvh rangeline-grid text-ink font-sans">
      {errorMessage && (
        <div className="fixed top-16 inset-x-0 flex justify-center z-50 pointer-events-none px-4">
          <div className="pointer-events-auto bg-surface border border-rose-500/40 text-ink px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2.5 animate-fade-in">
            <IconAlert className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span className="text-xs sm:text-sm font-medium flex items-center flex-wrap gap-y-1">
              {renderFormattedMessage(errorMessage)}
            </span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="ml-1 text-ink-muted hover:text-ink font-mono text-sm leading-none transition-colors"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {playerId && connectionState === "disconnected" && !errorMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-surface border border-amber-500/40 text-amber-400 px-4 py-2 rounded-xl shadow-2xl flex items-center gap-2 font-mono text-xs">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>Reconnecting to server...</span>
        </div>
      )}

      <Header
        gameState={gameState}
        isAuthenticated={!!playerId}
        isGuest={isGuest}
        isCreator={!!playerId && playerId === currentRoomCreatorId}
        currentUserId={playerId}
        playerName={playerName}
        hero={hero}
        connectionState={connectionState}
        onSitToggle={handleSitToggle}
        onLeave={handleLeave}
        autoRebuy={autoRebuy}
        setAutoRebuy={setAutoRebuy}
        currentRoomId={currentRoomId}
        onLeaveRoom={() => {
          if (hero) {
            handleStandUp().catch(console.error);
            setActiveRoom(null);
          }
          manualLobbyRef.current = true;
          leaveRoom();
          setGameState(null);
        }}
        onStandUp={handleStandUp}
        displayUnit={displayUnit}
        onToggleDisplayUnit={toggleDisplayUnit}
        feltTheme={feltTheme}
        onSelectFeltTheme={setFeltTheme}
        onOpenDashboard={() => setDashboardOpen(true)}
        onOpenUpgradeGuest={() => setUpgradeGuestOpen(true)}
        onSetRoomPassword={handleSetRoomPassword}
        onTransferHost={handleTransferHost}
        onCloseRoom={() => setCloseRoomConfirmOpen(true)}
        chatOpen={chatOpen}
        onToggleChat={handleToggleChat}
        unreadChatCount={unreadChatCount}
      />

      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-5 max-w-6xl w-full mx-auto relative pb-20 sm:pb-6">
        {!gameState ? (
          <div className="bg-surface border border-rim rounded-xl px-6 py-4 font-mono text-xs text-ink-muted">
            Connecting to room #{currentRoomId}...
          </div>
        ) : (
          <div className="w-full flex flex-col items-center">
            {hero && hero.sitting_out && (
              <SitOutBanner
                hero={hero}
                onSitIn={handleSitInDirect}
                onRebuyAndSitIn={handleRebuyAndSitIn}
              />
            )}

            {hero && gameState.phase === "Waiting" && (
              <WaitingPanel
                gameState={gameState}
                isCreator={!!playerId && playerId === currentRoomCreatorId}
                onStart={handleStartGame}
                onReset={handleResetGame}
                onSetBlinds={handleSetBlinds}
                onAddBot={handleAddBot}
                onToggleAutoDeal={handleSetAutoDeal}
              />
            )}

            <PokerTable
              gameState={gameState}
              playerId={playerId}
              onJoin={handleJoin}
              winningCards={winningCards}
              isShowdown={isShowdown}
              isCreator={!!playerId && playerId === currentRoomCreatorId}
              onKick={handleStandUp}
              onRabbitHunt={handleRabbitHunt}
              displayUnit={displayUnit}
              onToggleDisplayUnit={toggleDisplayUnit}
            />

            {!hero ? (
              <Lobby
                playerName={playerName}
                playerChips={playerChips}
                onJoin={handleJoin}
                onReset={handleResetGame}
                onLogout={handleLeave}
                onRebuy={handleRebuy}
                isTournament={gameState.starting_chips > 0}
                isCreator={!!playerId && playerId === currentRoomCreatorId}
              />
            ) : (
              gameState.phase !== "Waiting" && (
                <ActionPanel
                  gameState={gameState}
                  playerId={playerId}
                  onAction={handleAction}
                  showCards={hero.exposed_cards}
                  onShowCardsToggle={handleShowCardsToggle}
                  onRunItTwiceVote={handleRunItTwiceVote}
                  displayUnit={displayUnit}
                />
              )
            )}

            {hero && isShowdown && !gameState.tournament_result?.finished && (
              <WinnersOverlay
                lastWinners={gameState.last_winners!}
                onStartGame={handleStartGame}
                onResetGame={handleResetGame}
                isCreator={!!playerId && playerId === currentRoomCreatorId}
                autoDealDeadline={gameState.auto_deal_deadline}
                canRabbitHunt={gameState.can_rabbit_hunt}
                onRabbitHunt={handleRabbitHunt}
                bigBlind={gameState.big_blind}
                displayUnit={displayUnit}
              />
            )}

            {gameState.tournament_result?.finished && (
              <TournamentFinishModal
                result={gameState.tournament_result}
                isCreator={!!playerId && playerId === currentRoomCreatorId}
                currentUserId={playerId}
                onRematch={handleRematch}
                onLeaveRoom={() => {
                  if (hero) {
                    handleStandUp().catch(console.error);
                  }
                  leaveRoom();
                  setGameState(null);
                }}
              />
            )}
          </div>
        )}
      </main>

      {chatOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-30 lg:bg-transparent"
            onClick={handleToggleChat}
          />
          <aside className="fixed top-14 bottom-0 right-0 z-40 w-80 sm:w-96 shadow-2xl animate-fade-in">
            <ChatPanel
              chatMessages={gameState?.chat_messages || []}
              playerId={playerId}
              onSendMessage={sendMessage}
              onSendReaction={hero ? sendReaction : undefined}
              handHistory={gameState?.hand_history || []}
              observers={gameState?.observers || []}
              onClose={handleToggleChat}
            />
          </aside>
        </>
      )}

      {hero && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface border-t border-rim px-3 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleDisplayUnit}
            className="font-mono text-xs font-semibold text-accent bg-subtle border border-rim px-2.5 py-1.5 rounded-lg whitespace-nowrap tabular-nums"
            title="Toggle Chips / BB"
          >
            {formatAmount(hero.chips, gameState?.big_blind ?? 0, displayUnit)}
          </button>
          <label className="flex items-center space-x-1.5 text-xs font-medium text-ink-muted cursor-pointer select-none bg-subtle border border-rim px-2.5 py-1.5 rounded-lg">
            <input
              type="checkbox"
              checked={autoRebuy}
              onChange={(e) => setAutoRebuy(e.target.checked)}
              className="accent-[#19E28C] rounded"
            />
            <span>Auto</span>
          </label>
          <button
            type="button"
            onClick={handleSitToggle}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              hero.sitting_out
                ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                : "bg-subtle text-ink border-rim"
            }`}
          >
            {hero.sitting_out ? "Sit In" : "Sit Out"}
          </button>
          <button
            type="button"
            onClick={() => handleStandUp().catch(console.error)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border bg-subtle text-ink-muted border-rim"
          >
            Stand
          </button>
          <button
            type="button"
            onClick={() => {
              handleStandUp().catch(console.error);
              leaveRoom();
              setGameState(null);
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/25"
          >
            Leave
          </button>
        </div>
      )}

      <DashboardModal open={dashboardOpen} onClose={() => setDashboardOpen(false)} />
      <UpgradeGuestModal
        open={upgradeGuestOpen}
        currentUsername={playerName}
        onClose={() => setUpgradeGuestOpen(false)}
        onUpgraded={handleGuestUpgraded}
      />
      {closeRoomConfirmOpen && (
        <ConfirmModal
          title="Close Room"
          message="Closing the room will disconnect all players and stop any running bots."
          confirmLabel="Close Room"
          onConfirm={() => {
            setCloseRoomConfirmOpen(false);
            handleCloseRoom().catch(console.error);
          }}
          onCancel={() => setCloseRoomConfirmOpen(false)}
        />
      )}
    </div>
  );
}

function CopyableCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <code
      onClick={handleCopy}
      className="cursor-pointer bg-subtle hover:bg-elevated text-accent border border-rim-strong rounded px-1.5 py-0.5 mx-1 font-mono text-xs transition-colors inline-flex items-center gap-1 select-all"
      title="Click to copy"
    >
      {code}
      <span className="text-[10px] text-ink-dim font-normal">
        {copied ? "Copied" : "Copy"}
      </span>
    </code>
  );
}

function renderFormattedMessage(message: string) {
  if (!message.includes("`")) {
    return message;
  }
  const parts = message.split("`");
  return parts.map((part, index) => {
    if (index % 2 === 1) {
      return <CopyableCode key={index} code={part} />;
    }
    return <span key={index}>{part}</span>;
  });
}
