// REF-1 / REF-2: partner referral links carry only an opaque id (`?ref=ref_8x9k2m`), never personal data.
export const REFERRAL_COOKIE = "goat_ref";
export const REFERRAL_ID_PATTERN = /^ref_[a-z0-9]{6,12}$/;

export const SOURCE_LABELS = ["JA Cyprus", "UCY", "UNIC", "CUT", "Alumni", "Direct"] as const;

export const isReferralId = (value: unknown): value is string => typeof value === "string" && REFERRAL_ID_PATTERN.test(value);

/** Opaque id such as `ref_8x9k2m`; unambiguous lowercase alphanumerics. */
export function generateReferralId() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `ref_${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

export type ReferralRow = {
  id: string;
  source_label: string;
  visits_count: number;
  signups_count: number;
  created_at: string;
};

export const REFERRAL_COLUMNS = "id, source_label, visits_count, signups_count, created_at";

/** Share of visits that became a sign-up, as a percentage. */
export const conversionRate = (visits: number, signups: number) => (visits > 0 ? Math.min(100, (signups / visits) * 100) : 0);
