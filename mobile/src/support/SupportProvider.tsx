import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  purchaseMonthly,
  purchaseOneTime,
  readSupportTier,
  type PurchaseResult,
  type SupportTier,
} from "./purchases";

interface SupportContextValue {
  tier: SupportTier;
  loading: boolean;
  buyOneTime: () => Promise<PurchaseResult>;
  buyMonthly: () => Promise<PurchaseResult>;
  adsHidden: boolean;
}

const SupportContext = createContext<SupportContextValue | null>(null);

export function SupportProvider({ children }: { children: ReactNode }) {
  const [tier, setTier] = useState<SupportTier>("none");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setTier(await readSupportTier());
      setLoading(false);
    })();
  }, []);

  const buyOneTime = useCallback(async () => {
    const result = await purchaseOneTime();
    if (result.ok) setTier(result.tier);
    return result;
  }, []);

  const buyMonthly = useCallback(async () => {
    const result = await purchaseMonthly();
    if (result.ok) setTier(result.tier);
    return result;
  }, []);

  const value = useMemo(
    () => ({ tier, loading, buyOneTime, buyMonthly, adsHidden: tier === "monthly" }),
    [tier, loading, buyOneTime, buyMonthly],
  );

  return <SupportContext.Provider value={value}>{children}</SupportContext.Provider>;
}

export function useSupportTier(): SupportContextValue {
  const ctx = useContext(SupportContext);
  if (!ctx) throw new Error("useSupportTier must be used within SupportProvider");
  return ctx;
}
