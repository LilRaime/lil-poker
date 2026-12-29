import { useState, useEffect, useCallback } from "react";
import { pokerApi } from "../services/api";
import { RoomInfo } from "../types";

export function useAuth() {
  const [playerName, setPlayerName] = useState<string>(() => localStorage.getItem("poker_name") || "");
  const [playerChips, setPlayerChips] = useState<number>(() => {
    const raw = localStorage.getItem("poker_chips");
    if (raw === null || raw === "") return 10000;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 10000;
  });
  const [playerId, setPlayerId] = useState<string>(() => localStorage.getItem("poker_id") || "");
  const [isGuest, setIsGuest] = useState<boolean>(() => localStorage.getItem("poker_is_guest") === "true");
  const [activeRoom, setActiveRoom] = useState<RoomInfo | null>(null);

  const handleAuthSuccess = useCallback((uuid: string, username: string, chips: number, guest?: boolean, guestPassword?: string) => {
    localStorage.setItem("poker_id", uuid);
    localStorage.setItem("poker_name", username);
    localStorage.setItem("poker_chips", String(chips));
    const guestFlag = Boolean(guest);
    localStorage.setItem("poker_is_guest", String(guestFlag));
    if (guestFlag) {
      localStorage.setItem("guest_uuid", uuid);
      if (guestPassword) {
        localStorage.setItem("guest_password", guestPassword);
      }
    } else {
      localStorage.removeItem("guest_uuid");
      localStorage.removeItem("guest_password");
    }
    setPlayerId(uuid);
    setPlayerName(username);
    setPlayerChips(chips);
    setIsGuest(guestFlag);
  }, []);

  const handleGuestUpgraded = useCallback((uuid: string, username: string, chips: number) => {
    handleAuthSuccess(uuid, username, chips, false);
  }, [handleAuthSuccess]);

  const handleClearAuth = useCallback(() => {
    localStorage.removeItem("poker_id");
    localStorage.removeItem("poker_name");
    localStorage.removeItem("poker_chips");
    localStorage.removeItem("poker_is_guest");
    localStorage.removeItem("guest_uuid");
    localStorage.removeItem("guest_password");
    setPlayerId("");
    setPlayerName("");
    setIsGuest(false);
    setActiveRoom(null);
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const data = await pokerApi.checkAuth();
      handleAuthSuccess(data.uuid, data.username, data.chips, data.is_guest);
      setActiveRoom(data.active_room ?? null);
    } catch (err: any) {
      if (err.status === 401) {
        const guestUuid = localStorage.getItem("guest_uuid");
        const guestPassword = localStorage.getItem("guest_password");
        if (guestUuid && guestPassword) {
          try {
            const data = await pokerApi.resumeGuest(guestUuid, guestPassword);
            handleAuthSuccess(data.uuid, data.username, data.chips, true, guestPassword);
            setActiveRoom(data.active_room ?? null);
            return;
          } catch {
            localStorage.removeItem("guest_uuid");
            localStorage.removeItem("guest_password");
          }
        }
      }
      handleClearAuth();
    }
  }, [handleAuthSuccess, handleClearAuth]);

  const updateChips = useCallback((chips: number) => {
    setPlayerChips(chips);
    localStorage.setItem("poker_chips", String(chips));
  }, []);

  useEffect(() => {
    let ignore = false;
    pokerApi.checkAuth()
      .then((data) => {
        if (!ignore) {
          handleAuthSuccess(data.uuid, data.username, data.chips, data.is_guest);
          setActiveRoom(data.active_room ?? null);
        }
      })
      .catch((err: any) => {
        if (ignore) return;
        if (err?.status === 401) {
          const guestUuid = localStorage.getItem("guest_uuid");
          const guestPassword = localStorage.getItem("guest_password");
          if (guestUuid && guestPassword) {
            pokerApi.resumeGuest(guestUuid, guestPassword)
              .then((data) => {
                if (!ignore) {
                  handleAuthSuccess(data.uuid, data.username, data.chips, true, guestPassword);
                  setActiveRoom(data.active_room ?? null);
                }
              })
              .catch(() => {
                localStorage.removeItem("guest_uuid");
                localStorage.removeItem("guest_password");
                if (!ignore) handleClearAuth();
              });
            return;
          }
        }
        handleClearAuth();
      });

    return () => {
      ignore = true;
    };
  }, [handleAuthSuccess, handleClearAuth]);

  return {
    playerId,
    playerName,
    playerChips,
    isGuest,
    activeRoom,
    setActiveRoom,
    setPlayerId,
    setPlayerName,
    updateChips,
    handleAuthSuccess,
    handleGuestUpgraded,
    handleClearAuth,
    checkAuth,
  };
}
