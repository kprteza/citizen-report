import AsyncStorage from "@react-native-async-storage/async-storage";

export type SupportTier = "none" | "one_time" | "monthly";

const SUPPORT_KEY = "citizen-report.support.v1";

export const PRODUCT_ONE_TIME = "citizen_report_tip";
export const PRODUCT_MONTHLY = "citizen_report_supporter_monthly";

export interface PurchaseResult {
  ok: boolean;
  tier: SupportTier;
  error?: string;
}

export async function readSupportTier(): Promise<SupportTier> {
  const raw = await AsyncStorage.getItem(SUPPORT_KEY);
  if (raw === "one_time" || raw === "monthly") return raw;
  return "none";
}

async function writeTier(tier: SupportTier): Promise<void> {
  if (tier === "none") await AsyncStorage.removeItem(SUPPORT_KEY);
  else await AsyncStorage.setItem(SUPPORT_KEY, tier);
}

/** Dev-safe purchase shim. Replace with StoreKit / Play Billing in store builds. */
export async function purchaseOneTime(): Promise<PurchaseResult> {
  await writeTier("one_time");
  return { ok: true, tier: "one_time" };
}

export async function purchaseMonthly(): Promise<PurchaseResult> {
  await writeTier("monthly");
  return { ok: true, tier: "monthly" };
}

export async function restorePurchases(): Promise<SupportTier> {
  return readSupportTier();
}
