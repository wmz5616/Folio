import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MOBILE_MESSAGES, type MobileLocale, type MobileMessages } from "@/lib/i18n";

const THEME_KEY = "ig_mobile_theme";
const LOCALE_KEY = "ig_mobile_locale";

export interface ThemePalette {
  mode: "light" | "dark";
  bg: string;
  elevated: string;
  secondaryBg: string;
  text: string;
  secondaryText: string;
  border: string;
  primary: string;
  primaryButton: string;
  danger: string;
  success: string;
}

const LIGHT_PALETTE: ThemePalette = {
  mode: "light",
  bg: "#ffffff",
  elevated: "#ffffff",
  secondaryBg: "#efefef",
  text: "#0c1014",
  secondaryText: "#737373",
  border: "#dbdbdb",
  primary: "#0095F6",
  primaryButton: "#0064E0",
  danger: "#ed4956",
  success: "#1cd14f",
};

const DARK_PALETTE: ThemePalette = {
  mode: "dark",
  bg: "#0c1014",
  elevated: "#161b22",
  secondaryBg: "#262626",
  text: "#f5f5f5",
  secondaryText: "#a8a8a8",
  border: "#262626",
  primary: "#0095F6",
  primaryButton: "#0064E0",
  danger: "#ff4d4f",
  success: "#1cd14f",
};

interface ThemeContextValue {
  theme: ThemePalette;
  toggleTheme: () => Promise<void>;
  locale: MobileLocale;
  setLocale: (next: MobileLocale) => Promise<void>;
  t: MobileMessages;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<"light" | "dark">("light");
  const [locale, setLocaleState] = useState<MobileLocale>("zh-CN");

  useEffect(() => {
    AsyncStorage.multiGet([THEME_KEY, LOCALE_KEY])
      .then((entries) => {
        for (const [key, val] of entries) {
          if (key === THEME_KEY && (val === "light" || val === "dark")) {
            setMode(val);
          } else if (key === LOCALE_KEY && val && val in MOBILE_MESSAGES) {
            setLocaleState(val as MobileLocale);
          }
        }
      })
      .catch(() => {});
  }, []);

  const toggleTheme = useCallback(async () => {
    const next = mode === "dark" ? "light" : "dark";
    setMode(next);
    await AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
  }, [mode]);

  const setLocale = useCallback(async (next: MobileLocale) => {
    setLocaleState(next);
    await AsyncStorage.setItem(LOCALE_KEY, next).catch(() => {});
  }, []);

  const theme = mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const t = MOBILE_MESSAGES[locale] || MOBILE_MESSAGES["zh-CN"];

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, locale, setLocale, t }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
