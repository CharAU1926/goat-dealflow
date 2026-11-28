"use client";

import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import InterestControls from "@/components/cofounders/interest-controls";
import type { CofounderCard, InterestState } from "@/lib/cofounders";
import { COMMITMENT_LABELS, COMPANY_TYPE_LABELS, isHttpUrl, type Commitment, type CompanyType } from "@/lib/founder-profile";

type CofounderCardViewProps = { card: CofounderCard; state: InterestState; canExpress: boolean; contactEmail: string | null };

const MAX_SKILLS = 3;
const outlineButton = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/15 px-4 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white";
const commitmentBadge = "shrink-0 rounded-md border border-indigo-400/25 bg-indigo-400/10 px-2 py-0.5 text-[11px] font-medium text-indigo-200";
const companyBadge = "shrink-0 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300";

const COMPANY_SHORT_LABELS: Record<CompanyType, string> = { student: "Student", registered: "Registered" };

function Badges({ card }: { card: CofounderCard }) {
  const commitment = card.commitment && card.commitment in COMMITMENT_LABELS ? COMMITMENT_LABELS[card.commitment as Commitment] : null;
  const company = card.company_type && card.company_type in COMPANY_SHORT_LABELS ? COMPANY_SHORT_LABELS[card.company_type as CompanyType] : null;
  if (!commitment && !company) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {commitment && <span className={commitmentBadge}>{commitment}</span>}
      {company && <span className={companyBadge} title={COMPANY_TYPE_LABELS[card.company_type as CompanyType]}>{company}</span>}
    </div>
  );
}

const prettify = (value: string) => value.replace(/[_-]+/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());

export default function CofounderCardView({ card, state, canExpress, contactEmail }: CofounderCardViewProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const skills = card.skills ?? [];
  const roles = card.roles_sought ?? [];

  return (
    <article className="flex flex-col rounded-2xl border border-white/10 bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-lg font-semibold text-white">{card.name}</h2>
        <Badges card={card} />
      </div>
      {card.headline && <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-300">{card.headline}</p>}
      {card.location && <p className="mt-1 text-xs text-slate-500">{card.location}</p>}

      <div className="mt-5 space-y-3">
        {roles.length > 0 && <p className="text-xs text-slate-500">Looking for: <span className="text-slate-200">{roles.join(", ")}</span></p>}
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {skills.slice(0, MAX_SKILLS).map((skill) => <span key={skill} className="rounded-md bg-white/6 px-2.5 py-1 text-xs text-slate-300">{skill}</span>)}
            {skills.length > MAX_SKILLS && <span className="rounded-md px-1.5 py-1 text-xs text-slate-500">+{skills.length - MAX_SKILLS} more</span>}
          </div>
        )}
      </div>

      <div className="mt-auto flex items-stretch gap-2 pt-6">
        <button type="button" onClick={() => setDetailsOpen(true)} className={outlineButton}>View Details</button>
        <InterestControls userId={card.user_id} name={card.name} state={state} canExpress={canExpress} fill />
      </div>

      {detailsOpen && <DetailsModal card={card} state={state} canExpress={canExpress} contactEmail={contactEmail} onClose={() => setDetailsOpen(false)} />}
    </article>
  );
}

function DetailsModal({ card, state, canExpress, contactEmail, onClose }: CofounderCardViewProps & { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const titleId = `details-title-${card.user_id}`;
  const links = [
    { label: "LinkedIn", url: card.linkedin_url },
    { label: "GitHub", url: card.github_url },
    { label: "Portfolio", url: card.portfolio_url },
  ].filter((link): link is { label: string; url: string } => Boolean(link.url) && isHttpUrl(link.url as string));

  const hasEquity = card.equity_min !== null && card.equity_max !== null;
  const facts: { label: string; value: string }[] = [
    ...(card.location ? [{ label: "Location", value: card.location }] : []),
    ...(hasEquity ? [{ label: "Equity expectation", value: `${Math.round(card.equity_min as number)}% – ${Math.round(card.equity_max as number)}%` }] : []),
    ...(card.stage_pref ? [{ label: "Stage preference", value: prettify(card.stage_pref) }] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl border border-white/10 bg-slate-900 shadow-2xl shadow-black/50 sm:rounded-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-white/10 p-5 sm:p-6">
          <div className="min-w-0">
            <h2 id={titleId} className="text-xl font-semibold text-white">{card.name}</h2>
            {card.headline && <p className="mt-1 text-sm leading-6 text-slate-300">{card.headline}</p>}
            <div className="mt-3"><Badges card={card} /></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" autoFocus className="rounded-md p-2 text-slate-500 transition-colors hover:bg-white/5 hover:text-white"><X size={18} /></button>
        </header>

        <div className="space-y-6 overflow-y-auto p-5 sm:p-6">
          {card.bio && (
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">About</h3>
              <p className="whitespace-pre-line text-sm leading-7 text-slate-300">{card.bio}</p>
            </div>
          )}

          {facts.length > 0 && (
            <dl className="grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-2">
              {facts.map((fact) => (
                <div key={fact.label} className="bg-slate-900 p-4">
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{fact.label}</dt>
                  <dd className="mt-1 text-sm text-white">{fact.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {(card.languages ?? []).length > 0 && (
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Languages</h3>
              <div className="flex flex-wrap gap-2">{(card.languages ?? []).map((language) => <span key={language} className="rounded-md bg-white/6 px-2.5 py-1 text-xs text-slate-300">{language}</span>)}</div>
            </div>
          )}

          {(card.roles_sought ?? []).length > 0 && (
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Looking for</h3>
              <p className="text-sm text-slate-200">{(card.roles_sought ?? []).join(", ")}</p>
            </div>
          )}

          {(card.skills ?? []).length > 0 && (
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Skills</h3>
              <div className="flex flex-wrap gap-2">{(card.skills ?? []).map((skill) => <span key={skill} className="rounded-md bg-white/6 px-2.5 py-1 text-xs text-slate-300">{skill}</span>)}</div>
            </div>
          )}

          {links.length > 0 && (
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Career links</h3>
              <div className="flex flex-wrap gap-2">
                {links.map((link) => (
                  <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/20">
                    {link.label}<ExternalLink size={12} aria-hidden />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 p-5 sm:p-6">
          <InterestControls userId={card.user_id} name={card.name} state={state} canExpress={canExpress} threadLabel="Open Message Thread" contactEmail={contactEmail} />
        </footer>
      </section>
    </div>
  );
}
