/**
 * Interne audit: regels zonder databank (BESLIST Rob, 16/12/2026).
 *
 * - Submenu's: Compliance audit (nu), VCA en FOD compliance (later).
 * - Cyclus: concept -> geopend -> afgesloten; afsluiten maakt één nieuw concept.
 *   Heropenen kan met reden; opnieuw afsluiten geeft een nieuwe versie met nieuwe datum.
 * - Beoordelen enkel in een geopende audit: OK, NOK of NVT met vaststelling.
 * - Een NOK zonder (niet-geschrapte) actie blokkeert het afsluiten; NVT zonder reden niet.
 * - Percentage conform = OK / (OK + NOK), per boek en in totaal (NVT telt niet mee).
 *   Dat is een hulpmiddel, geen wettelijk oordeel.
 */
import { CODEX_BOEKEN } from "./actie-regels";
import { KisFout } from "./fouten";

export const AUDIT_SOORTEN = [
  { code: "compliance", naam: "Compliance audit", beschikbaar: true,
    omschrijving: "Checklijst met eisen per boek van de Codex welzijn op het werk. Elke NOK wordt een actie voor het GPP en het JAP." },
  { code: "vca", naam: "VCA-audit", beschikbaar: false, omschrijving: "Later beschikbaar." },
  { code: "fod", naam: "FOD compliance", beschikbaar: false, omschrijving: "Later beschikbaar." },
] as const;
export type AuditSoort = (typeof AUDIT_SOORTEN)[number]["code"];
export function auditSoortNaam(code: string): string {
  return AUDIT_SOORTEN.find((s) => s.code === code)?.naam ?? code;
}
export function isBeschikbareSoort(code: string): code is AuditSoort {
  return AUDIT_SOORTEN.some((s) => s.code === code && s.beschikbaar);
}

export const AUDIT_STATUSSEN = ["concept", "geopend", "afgesloten"] as const;
export type AuditStatus = (typeof AUDIT_STATUSSEN)[number];
export const AUDIT_STATUS_NAMEN: Record<AuditStatus, string> = {
  concept: "Concept – voorbereiding",
  geopend: "Geopend – beoordeling bezig",
  afgesloten: "Afgesloten",
};

export const RESULTATEN = ["ok", "nok", "nvt"] as const;
export type Resultaat = (typeof RESULTATEN)[number];
export const RESULTAAT_NAMEN: Record<Resultaat, string> = { ok: "OK", nok: "NOK", nvt: "NVT" };
export function isResultaat(x: unknown): x is Resultaat {
  return typeof x === "string" && (RESULTATEN as readonly string[]).includes(x);
}

export const HERKOMST_NAMEN: Record<string, string> = {
  checklijst: "Checklijst",
  eigen: "Eigen eis",
  vrij: "Buiten de checklijst",
};

export const MAX_AUDIT_TITEL = 200;
export const MAX_AUDITOREN = 1000;
export const MAX_OMVANG = 5000;
export const MAX_VASTSTELLING = 5000;
export const MAX_EIS = 5000;
export const MAX_CATEGORIE = 200;
export const MAX_VERWIJZING = 200;
export const MAX_ACTIE_TITEL = 200;
export const MAX_ACTIE_TOELICHTING = 10000;
export const MAX_AFSLUIT_VERMELDING = 1000;
export const MAX_HEROPEN_REDEN = 1000;

export const BOEK_CODES = CODEX_BOEKEN.map((b) => b.code);
export function boekNaam(code: string): string {
  return CODEX_BOEKEN.find((b) => b.code === code)?.naam ?? code;
}

export function auditNummer(a: { jaar: number; volgnummer: number }): string {
  return `AUD-${a.jaar}-${String(a.volgnummer).padStart(4, "0")}`;
}

const tekst = (t: string | null | undefined, max: number, veld: string, verplicht = false): string | null => {
  const x = (t ?? "").replace(/\r\n/g, "\n").trim();
  if (x.length > max) throw new KisFout(`${veld} is te lang (maximaal ${max} tekens).`);
  if (verplicht && !x) throw new KisFout(`Vul ${veld.toLowerCase()} in.`);
  return x || null;
};

export interface AuditGegevensInvoer { titel?: string; auditoren?: string; omvang?: string; gppId?: string; japId?: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const leesId = (x: string | undefined, veld: string) => {
  const v = (x ?? "").trim();
  if (!v) return null;
  if (!UUID.test(v)) throw new KisFout(`Kies ${veld}.`);
  return v;
};

export function controleerAuditGegevens(i: AuditGegevensInvoer) {
  const titel = (tekst(i.titel, MAX_AUDIT_TITEL, "De titel", true) ?? "").replace(/\s+/g, " ");
  return {
    titel,
    auditoren: tekst(i.auditoren, MAX_AUDITOREN, "Auditor(en)"),
    omvang: tekst(i.omvang, MAX_OMVANG, "De omvang"),
    gppId: leesId(i.gppId, "een GPP"),
    japId: leesId(i.japId, "een JAP"),
  };
}

export function controleerBeoordeling(i: { resultaat?: string; vaststelling?: string }) {
  const r = (i.resultaat ?? "").trim();
  if (r && !isResultaat(r)) throw new KisFout("Kies OK, NOK of NVT.");
  return { resultaat: (r || null) as Resultaat | null, vaststelling: tekst(i.vaststelling, MAX_VASTSTELLING, "De vaststelling") };
}

export interface EisInvoer {
  boek?: string; verwijzing?: string; categorie?: string; eis?: string; actieTitel?: string; actieToelichting?: string;
}
export function controleerEis(i: EisInvoer) {
  const boek = (i.boek ?? "").trim() || "andere";
  if (!BOEK_CODES.includes(boek as (typeof BOEK_CODES)[number])) throw new KisFout("Kies een boek van de Codex of 'andere'.");
  return {
    boek,
    verwijzing: tekst(i.verwijzing, MAX_VERWIJZING, "De verwijzing"),
    categorie: (tekst(i.categorie, MAX_CATEGORIE, "Het onderwerp", true) ?? "").replace(/\s+/g, " "),
    eis: tekst(i.eis, MAX_EIS, "De eis", true) as string,
    actieTitel: tekst(i.actieTitel, MAX_ACTIE_TITEL, "Het actievoorstel")?.replace(/\s+/g, " ") ?? null,
    actieToelichting: tekst(i.actieToelichting, MAX_ACTIE_TOELICHTING, "De toelichting"),
  };
}

export function controleerReden(t: string | null | undefined): string {
  const r = tekst(t, MAX_HEROPEN_REDEN, "De reden");
  if (!r) throw new KisFout("Geef een reden om de audit te heropenen.");
  return r;
}

export function controleerVermelding(t: string | null | undefined): string | null {
  return tekst(t, MAX_AFSLUIT_VERMELDING, "De vermelding");
}

/* ---------------- Telling en percentage ---------------- */

export interface Telling { ok: number; nok: number; nvt: number; open: number; vervallen: number; totaal: number; percentage: number | null }

/** OK / (OK + NOK) in procent, afgerond; null als er nog geen OK of NOK is. NVT en vervallen eisen tellen niet mee. */
export function percentageConform(t: Pick<Telling, "ok" | "nok">): number | null {
  const n = t.ok + t.nok;
  return n === 0 ? null : Math.round((t.ok / n) * 100);
}

export function tel(vragen: readonly { resultaat: string | null; vervallen: boolean }[]): Telling {
  const t = { ok: 0, nok: 0, nvt: 0, open: 0, vervallen: 0, totaal: 0 };
  for (const v of vragen) {
    if (v.vervallen) { t.vervallen++; continue; }
    t.totaal++;
    if (v.resultaat === "ok") t.ok++;
    else if (v.resultaat === "nok") t.nok++;
    else if (v.resultaat === "nvt") t.nvt++;
    else t.open++;
  }
  return { ...t, percentage: percentageConform(t) };
}

/** Telling per boek (in de volgorde van de Codex) en in totaal. */
export function telPerBoek<V extends { boek: string; resultaat: string | null; vervallen: boolean }>(vragen: readonly V[]) {
  const boeken = BOEK_CODES.filter((b) => vragen.some((v) => v.boek === b));
  return {
    boeken: boeken.map((b) => ({ boek: b, naam: boekNaam(b), telling: tel(vragen.filter((v) => v.boek === b)) })),
    totaal: tel(vragen),
  };
}

/**
 * Wat het afsluiten nog tegenhoudt (dezelfde regels als de databank):
 * niet-beoordeelde eisen en NOK's zonder actie.
 */
export function afsluitBlokkades(vragen: readonly { id: string; resultaat: string | null; vervallen: boolean; acties: number; label: string }[]) {
  return {
    onbeoordeeld: vragen.filter((v) => !v.vervallen && !v.resultaat),
    nokZonderActie: vragen.filter((v) => v.resultaat === "nok" && v.acties === 0),
  };
}
