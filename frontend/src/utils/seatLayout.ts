export const SEAT_LAYOUTS: Record<number, number[]> = {
  2: [0, 4],
  3: [0, 3, 5],
  4: [0, 2, 4, 6],
  5: [0, 2, 3, 5, 6],
  6: [0, 1, 3, 4, 5, 7],
  7: [0, 1, 2, 3, 5, 6, 7],
  8: [0, 1, 2, 3, 4, 5, 6, 7],
};

export function clampMaxPlayers(maxPlayers?: number): number {
  if (typeof maxPlayers !== "number" || !Number.isFinite(maxPlayers)) {
    return 8;
  }
  const n = Math.floor(maxPlayers);
  if (n < 2 || n > 8) {
    return 8;
  }
  return n;
}

export function getVisualSeatIndex(
  seatIdx: number,
  heroSeat: number,
  maxPlayers: number,
  hasHero: boolean
): number {
  const n = clampMaxPlayers(maxPlayers);
  const logical = hasHero
    ? (((seatIdx - heroSeat) % n) + n) % n
    : ((seatIdx % n) + n) % n;
  return SEAT_LAYOUTS[n][logical] ?? logical;
}
