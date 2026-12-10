import { useEffect, type CSSProperties } from "react";
import { Platform, View } from "react-native";
import { useLocale } from "../i18n/LocaleProvider";

const HEADER_HEIGHT = 56;

/**
 * Shared 56px top navigation bar for the public web dashboard (/dashboard/),
 * matching the server-rendered header on / and /privacy pixel-for-pixel.
 */
export default function SiteWebChrome() {
  const { locale, setLocale } = useLocale();

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem("cr_lang");
      if ((stored === "ja" || stored === "en") && stored !== locale) {
        setLocale(stored);
      }
    } catch {
      /* ignore storage restrictions */
    }
  }, []);

  const switchLang = (next: "ja" | "en") => {
    setLocale(next);
    if (Platform.OS === "web" && typeof document !== "undefined") {
      try {
        window.localStorage.setItem("cr_lang", next);
      } catch {
        /* ignore */
      }
      document.cookie = `cr_lang=${next};path=/;max-age=31536000;SameSite=Lax`;
    }
  };

  if (Platform.OS !== "web") return null;

  const isJa = locale === "ja";

  const headerStyle: CSSProperties = {
    height: HEADER_HEIGHT,
    minHeight: HEADER_HEIGHT,
    width: "100%",
    backgroundColor: "rgba(11, 18, 32, 0.96)",
    borderBottom: "1px solid #1e293b",
    display: "flex",
    alignItems: "center",
    zIndex: 1200,
    fontFamily: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
  };

  const innerStyle: CSSProperties = {
    width: "100%",
    maxWidth: "72rem",
    height: "100%",
    margin: "0 auto",
    padding: "0 1.25rem",
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    boxSizing: "border-box",
  };

  const logoStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    fontWeight: 800,
    fontSize: "0.98rem",
    letterSpacing: "-0.025em",
    color: "#f8fafc",
    textDecoration: "none",
    marginRight: "auto",
    whiteSpace: "nowrap",
  };

  const navStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "0.25rem",
  };

  const linkBase: CSSProperties = {
    color: "#94a3b8",
    textDecoration: "none",
    fontWeight: 600,
    fontSize: "0.875rem",
    padding: "0.38rem 0.75rem",
    borderRadius: 8,
    whiteSpace: "nowrap",
  };

  const linkActive: CSSProperties = {
    ...linkBase,
    color: "#f8fafc",
    backgroundColor: "rgba(59, 130, 246, 0.16)",
  };

  const switchWrap: CSSProperties = {
    display: "inline-flex",
    border: "1px solid #1e293b",
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#111b2e",
    marginLeft: "0.25rem",
  };

  const langBtn = (active: boolean): CSSProperties => ({
    border: 0,
    backgroundColor: active ? "#3b82f6" : "transparent",
    color: active ? "#ffffff" : "#94a3b8",
    fontWeight: 700,
    fontSize: "0.72rem",
    padding: "0.36rem 0.58rem",
    cursor: "pointer",
  });

  return (
    <View style={{ width: "100%", zIndex: 1200 }}>
      <header style={headerStyle}>
        <div style={innerStyle}>
          <a href="/" style={logoStyle}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2C7.58 2 4 5.58 4 10c0 5.5 8 12 8 12s8-6.5 8-12c0-4.42-3.58-8-8-8z"
                fill="#f8fafc"
              />
              <circle cx="12" cy="10" r="3.4" fill="#ef4444" />
            </svg>
            <span>Citizen Report</span>
          </a>
          <nav style={navStyle} aria-label="Main">
            <a href="/" style={linkBase}>
              {isJa ? "ホーム" : "Home"}
            </a>
            <a href="/dashboard/" style={linkActive}>
              {isJa ? "ライブマップ" : "Live Map"}
            </a>
            <a href="/privacy" style={linkBase}>
              {isJa ? "プライバシー" : "Privacy"}
            </a>
          </nav>
          <div style={switchWrap} role="group" aria-label="Language">
            <button type="button" style={langBtn(isJa)} onClick={() => switchLang("ja")}>
              JA
            </button>
            <button type="button" style={langBtn(!isJa)} onClick={() => switchLang("en")}>
              EN
            </button>
          </div>
        </div>
      </header>
    </View>
  );
}
