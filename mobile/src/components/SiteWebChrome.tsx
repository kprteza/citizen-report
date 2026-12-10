import { useEffect, useState, type CSSProperties } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/ThemeProvider";

type ApkManifest = {
  version: string;
  apkUrl: string;
};

function NavAnchor({
  href,
  children,
  style,
}: {
  href: string;
  children: string;
  style?: object;
}) {
  if (Platform.OS === "web") {
    return (
      <a href={href} style={style as CSSProperties}>
        {children}
      </a>
    );
  }
  return (
    <Pressable accessibilityRole="link" onPress={() => {}}>
      <Text>{children}</Text>
    </Pressable>
  );
}

/** Home / download links on the public web dashboard (not the mobile app). */
export default function SiteWebChrome() {
  const { theme, mode } = useTheme();
  const [apk, setApk] = useState<ApkManifest | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/downloads/android/version.json");
        if (!res.ok) return;
        const body = (await res.json()) as ApkManifest;
        if (
          typeof body.version === "string" &&
          typeof body.apkUrl === "string" &&
          body.apkUrl
        ) {
          if (!cancelled) setApk(body);
        }
      } catch {
        /* optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const glassBg = mode === "dark" ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.94)";
  const border = mode === "dark" ? "rgba(148, 163, 184, 0.25)" : "rgba(15, 23, 42, 0.12)";
  const linkStyle = {
    color: theme.colors.text,
    textDecoration: "none",
    fontSize: 13,
    fontWeight: 700 as const,
    paddingVertical: 6,
    paddingHorizontal: 10,
  };

  return (
    <View style={styles.bar} pointerEvents="box-none">
      <View
        style={[
          styles.pill,
          { backgroundColor: glassBg, borderColor: border },
        ]}
        pointerEvents="auto"
      >
        <NavAnchor href="/" style={linkStyle}>
          ← Home / ホーム
        </NavAnchor>
        {apk ? (
          <>
            <Text style={[styles.sep, { color: theme.colors.textMuted }]}>|</Text>
            <NavAnchor
              href={apk.apkUrl}
              style={linkStyle}
              children={`APK v${apk.version}`}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    top: 12,
    right: 14,
    zIndex: 1200,
    maxWidth: "46%",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  sep: { fontSize: 12, paddingHorizontal: 2 },
});