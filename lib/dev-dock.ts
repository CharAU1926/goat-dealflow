// Shared by the DevDock UI and its server actions. Contains no secrets.
export const DEV_PERSONAS = ["founder", "verified_investor", "unverified_investor", "operator"] as const;
export type DevPersona = (typeof DEV_PERSONAS)[number];

export const DEV_PERSONA_LABELS: Record<DevPersona, string> = {
  founder: "Log in as Founder",
  verified_investor: "Log in as Verified Investor",
  unverified_investor: "Log in as Unverified Investor",
  operator: "Log in as Master Operator",
};

/** The dock is shown in `next dev`, or anywhere NEXT_PUBLIC_SHOW_DEV_DOCK=true is set. */
export const isDevDockEnabled = () => process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_SHOW_DEV_DOCK === "true";

export const DEV_NAV_LINKS = [
  { label: "Landing Page", href: "/" },
  { label: "Campaign 3-Card Deck", href: "/d/pilot-cyprus-1" },
  { label: "Co-Founder Browse", href: "/cofounders" },
  { label: "Daily Deal Deck", href: "/deck" },
  { label: "Saved Deals Pipeline", href: "/pipeline" },
  { label: "Investor Mandate", href: "/investor/mandate" },
  { label: "Investor Verification", href: "/investor/verification" },
  { label: "Founder Profile Editor", href: "/founder/profile" },
  { label: "Operator Review Console", href: "/operator/review" },
] as const;
