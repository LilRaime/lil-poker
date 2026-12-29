export type DisplayUnit = "chips" | "bb";

function formatBBNumber(bb: number): string {
  const rounded = Math.round(bb * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return `${Math.round(rounded).toLocaleString()} BB`;
  }
  return `${rounded.toFixed(1)} BB`;
}

export function formatAmount(chips: number, bigBlind: number, unit: DisplayUnit): string {
  if (unit === "chips" || !bigBlind || bigBlind <= 0) {
    return chips.toLocaleString();
  }
  return formatBBNumber(chips / bigBlind);
}

export function formatSignedAmount(chips: number, bigBlind: number, unit: DisplayUnit): string {
  const absFormatted = formatAmount(Math.abs(chips), bigBlind, unit);
  if (chips > 0) return `+${absFormatted}`;
  if (chips < 0) return `-${absFormatted}`;
  return absFormatted;
}
