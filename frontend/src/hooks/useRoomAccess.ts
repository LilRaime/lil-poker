import { useCallback, useEffect, useState } from "react";
import { pokerApi } from "../services/api";

export type RoomAccessStatus = "idle" | "checking" | "granted" | "locked" | "not_found";

interface Checked {
  roomId: string;
  status: "granted" | "locked" | "not_found";
  name: string;
}

export function useRoomAccess(playerId: string, roomId: string | null) {
  const [checked, setChecked] = useState<Checked | null>(null);

  useEffect(() => {
    if (!playerId || !roomId) return;
    let ignore = false;
    pokerApi
      .getRoomAccess(roomId)
      .then((res) => {
        if (ignore) return;
        setChecked({
          roomId,
          status: res.has_password && !res.unlocked ? "locked" : "granted",
          name: res.name,
        });
      })
      .catch((err: any) => {
        if (ignore) return;
        if (err?.status === 404) {
          setChecked({ roomId, status: "not_found", name: "" });
          return;
        }
        setChecked({ roomId, status: "granted", name: "" });
      });
    return () => {
      ignore = true;
    };
  }, [playerId, roomId]);

  const unlock = useCallback(
    async (password: string) => {
      if (!roomId) return;
      await pokerApi.unlockRoom(roomId, password);
      setChecked((prev) => ({ roomId, status: "granted", name: prev?.name ?? "" }));
    },
    [roomId]
  );

  let status: RoomAccessStatus = "idle";
  if (playerId && roomId) {
    status = checked && checked.roomId === roomId ? checked.status : "checking";
  }

  return { status, roomName: checked?.roomId === roomId ? checked?.name ?? "" : "", unlock };
}
