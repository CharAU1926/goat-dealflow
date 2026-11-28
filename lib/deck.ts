import { effectiveCompanyType, expandMandateSectors, type MandateRow } from "@/lib/mandate";

// MT-1 / CS-5 / DK-10: how a saved mandate becomes database filters for the daily deal deck.
// Empty sectors, stages or geographies (and Pan-European) add no filter at all.
export const DECK_LIMIT = 50;

// Companies store a free-text location ("Limassol, Cyprus"), so geography matches the country or
// one of its main cities. Pan-European means "no geographic restriction".
const GEOGRAPHY_TERMS: Record<string, readonly string[]> = {
  cyprus: ["Cyprus", "Nicosia", "Limassol", "Larnaca", "Paphos", "Famagusta"],
  greece: ["Greece", "Athens", "Thessaloniki", "Patras", "Heraklion", "Piraeus"],
};

/** A PostgREST `or` filter for the chosen geographies, or null when there is nothing to restrict. */
export function locationFilter(geographies: readonly string[]): string | null {
  if (geographies.length === 0 || geographies.includes("pan_european")) return null;
  const terms = geographies.flatMap((geography) => GEOGRAPHY_TERMS[geography] ?? []);
  return terms.length > 0 ? terms.map((term) => `location.ilike.%${term}%`).join(",") : null;
}

/** CS-5: 'all_investors' by default; 'student_funds_only' only for investors who include and fund student companies. */
export function allowedFundingScopes(row: Pick<MandateRow, "funds_student_companies" | "mandate_company_type"> | null): string[] {
  return effectiveCompanyType(row) === "include_student" ? ["all_investors", "student_funds_only"] : ["all_investors"];
}

export type DeckCriteria = {
  scopes: string[];
  sectorTags: string[];
  stages: string[];
  location: string | null;
  chequeMin: number | null;
  chequeMax: number | null;
};

export function deckCriteria(row: MandateRow | null): DeckCriteria {
  return {
    scopes: allowedFundingScopes(row),
    sectorTags: expandMandateSectors(row?.mandate_sectors ?? []),
    stages: row?.mandate_stages ?? [],
    location: locationFilter(row?.mandate_geographies ?? []),
    chequeMin: row?.cheque_min ?? null,
    chequeMax: row?.cheque_max ?? null,
  };
}

export const hasMandateCriteria = (row: MandateRow | null) =>
  Boolean(row && (row.mandate_sectors.length || row.mandate_stages.length || row.mandate_geographies.length || row.cheque_min != null || row.cheque_max != null));
