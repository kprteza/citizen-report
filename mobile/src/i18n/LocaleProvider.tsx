import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import i18n, { LOCALE_STORAGE_KEY, type AppLocale, SUPPORTED_LOCALES } from "../i18n";

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(
    (i18n.language === "ja" ? "ja" : "en") as AppLocale,
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      const stored = await AsyncStorage.getItem(LOCALE_STORAGE_KEY);
      if (stored === "en" || stored === "ja") {
        setLocaleState(stored);
        await i18n.changeLanguage(stored);
      }
      setReady(true);
    })();
  }, []);

  const setLocale = useCallback(async (next: AppLocale) => {
    setLocaleState(next);
    await i18n.changeLanguage(next);
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    const onLanguageChanged = (lng: string) => {
      const next = lng === "ja" ? "ja" : "en";
      setLocaleState(next);
    };
    i18n.on("languageChanged", onLanguageChanged);
    return () => i18n.off("languageChanged", onLanguageChanged);
  }, []);

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);

  if (!ready) return null;

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used within LocaleProvider");
  return ctx;
}

export function useIssueTypeLabel(value: string): string {
  const { t } = useTranslation();
  return t(`issueTypes.${value}`);
}

export function isAppLocale(value: string): value is AppLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
