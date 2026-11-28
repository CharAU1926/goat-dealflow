import Link from "next/link";

const LINKS = [
  { key: "queue", href: "/operator/review", label: "Review Queue" },
  { key: "waitlist", href: "/operator/review?tab=waitlist", label: "Waitlist" },
  { key: "cofounders", href: "/cofounders", label: "Co-Founder Directory" },
  { key: "deck", href: "/deck", label: "Investor Deal Deck" },
  { key: "preview", href: "/d/pilot-cyprus-1", label: "Public Preview Deck" },
  { key: "pipeline", href: "/pipeline", label: "Saved Pipeline" },
  { key: "landing", href: "/", label: "Landing Page" },
] as const;

// Master operator quick navigation: one click to every core surface of the product.
export function OperatorNav({ current }: { current: (typeof LINKS)[number]["key"] | null }) {
  return (
    <nav aria-label="Operator navigation" className="mb-4 mt-2 flex flex-wrap gap-2">
      {LINKS.map((link) => (
        <Link key={link.key} href={link.href} aria-current={link.key === current ? "page" : undefined} className={`inline-flex min-h-9 items-center rounded-full border px-3.5 text-xs font-medium transition-colors ${link.key === current ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-200" : "border-white/10 text-slate-400 hover:border-emerald-400/30 hover:text-emerald-300"}`}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

// A small way back to the console, shown on shared pages to operators only.
export function OperatorBadge() {
  return (
    <Link href="/operator/review" className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 transition-colors hover:bg-emerald-400/10">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      Operator Console
    </Link>
  );
}
