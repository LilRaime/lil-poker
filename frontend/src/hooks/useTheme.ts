import { useCallback, useEffect, useState } from "react";

export type FeltTheme = "charcoal" | "emerald" | "sapphire" | "burgundy";

const VALID_FELTS: FeltTheme[] = ["charcoal", "emerald", "sapphire", "burgundy"];

export function useTheme() {
  const [feltTheme, setFeltThemeState] = useState<FeltTheme>(() => {
    const saved = localStorage.getItem("felt_theme") as FeltTheme | null;
    return saved && VALID_FELTS.includes(saved) ? saved : "charcoal";
  });

  useEffect(() => {
    document.body.classList.remove("felt-emerald", "felt-sapphire", "felt-burgundy", "felt-charcoal");
    document.body.classList.add(`felt-${feltTheme}`);
    localStorage.setItem("felt_theme", feltTheme);
  }, [feltTheme]);

  const setFeltTheme = useCallback((next: FeltTheme) => {
    setFeltThemeState(next);
  }, []);

  return {
    feltTheme,
    setFeltTheme,
  };
}
