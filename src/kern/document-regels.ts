/**
 * Documentregels zonder databank (stap 6): soorten, hoofdstukken, statussen,
 * nummering en invoercontrole. Ook bruikbaar in schermen. De server en de
 * databank controleren alles opnieuw.
 */
import { KisFout } from "./fouten";
import { controleerDatum } from "./profiel-regels";

export const MAX_DOC_TITEL = 200;
export const MAX_DOC_OMSCHRIJVING = 4000;
export const MAX_WIJZIGING = 2000;
export const MAX_VERVAL_REDEN = 500;

/**
 * VOORSTEL: soorten documenten. Vaste lijst (de databank kent dezelfde codes).
 * "Sjabloon" = een blanco sjabloon van het bedrijf; de bibliotheek toont die apart.
 */
export const DOCUMENT_SOORTEN = [
  { code: "procedure", naam: "Procedure" },
  { code: "instructie", naam: "Werkinstructie" },
  { code: "beleidsverklaring", naam: "Beleidsverklaring" },
  { code: "risicoanalyse", naam: "Risicoanalyse" },
  { code: "verslag", naam: "Verslag" },
  { code: "rapport", naam: "Rapport" },
  { code: "attest", naam: "Attest of keuringsverslag" },
  { code: "register", naam: "Register" },
  { code: "formulier", naam: "Formulier" },
  { code: "sjabloon", naam: "Sjabloon (blanco)" },
  { code: "andere", naam: "Andere" },
] as const;
export type DocumentSoort = (typeof DOCUMENT_SOORTEN)[number]["code"];

export function soortNaam(code: string): string {
  return DOCUMENT_SOORTEN.find((s) => s.code === code)?.naam ?? code;
}

/**
 * Hoofdstuk dat het document beheert en waar het, naast de bibliotheek, ook
 * getoond wordt. Latere hoofdstukken (procedures, audit, meldingen ...)
 * worden hier toegevoegd wanneer ze gebouwd worden.
 */
export const DOCUMENT_HOOFDSTUKKEN = [
  { code: "bibliotheek", naam: "Bibliotheek", pad: "/bibliotheek" },
  { code: "bedrijfsprofiel", naam: "Bedrijfsprofiel (basisdocument)", pad: "/bedrijfsprofiel" },
] as const;
export type DocumentHoofdstuk = (typeof DOCUMENT_HOOFDSTUKKEN)[number]["code"];

export function hoofdstukNaam(code: string): string {
  return DOCUMENT_HOOFDSTUKKEN.find((h) => h.code === code)?.naam ?? code;
}

export const VERSIE_STATUS_NAMEN: Record<string, string> = {
  concept: "Concept",
  definitief: "Definitief",
  geschrapt: "Geschrapt",
};

/** Leesbaar nummer, bv. DOC-2026-0007. */
export function documentNummer(d: { jaar: number; volgnummer: number }): string {
  return `DOC-${d.jaar}-${String(d.volgnummer).padStart(4, "0")}`;
}

/**
 * Status van het document als geheel, afgeleid uit de versies:
 * - Vervallen: niet meer geldig (ingetrokken), alle versies blijven raadpleegbaar.
 * - Geldig: er is minstens één definitieve versie.
 * - Concept: nog geen definitieve versie.
 */
export type DocumentStatus = "concept" | "geldig" | "vervallen";
export const DOCUMENT_STATUS_NAMEN: Record<DocumentStatus, string> = { concept: "Concept", geldig: "Geldig", vervallen: "Vervallen" };

export function documentStatus(d: { vervallenOp: Date | null; geldendeVersie: number | null }): DocumentStatus {
  if (d.vervallenOp) return "vervallen";
  return d.geldendeVersie ? "geldig" : "concept";
}

/** Rol van een versie in de lijst: geldende, vervangen (oudere definitieve), concept of geschrapt. */
export function versieRol(v: { status: string; versienummer: number }, geldendeVersie: number | null): string {
  if (v.status === "definitief") return v.versienummer === geldendeVersie ? "Geldende versie" : "Vervangen";
  return VERSIE_STATUS_NAMEN[v.status] ?? v.status;
}

/** Een herzieningsdatum die verstreken is (enkel een signaal, geen wettelijke termijn). */
export function teHerzien(herzienTegen: string | null, vandaag: string): boolean {
  return !!herzienTegen && herzienTegen <= vandaag;
}

export interface DocumentInvoer {
  titel: string;
  omschrijving?: string | null;
  soort?: string | null;
  hoofdstuk?: string | null;
  vertrouwelijk?: boolean;
  herzienTegen?: string | null;
}

export interface GecontroleerdDocument {
  titel: string; omschrijving: string | null; soort: DocumentSoort; hoofdstuk: DocumentHoofdstuk;
  vertrouwelijk: boolean; herzienTegen: string | null;
}

/** Controleert en normaliseert de gegevens van een document. Gooit een KisFout. */
export function controleerDocument(i: DocumentInvoer): GecontroleerdDocument {
  const titel = (i.titel ?? "").replace(/\s+/g, " ").trim();
  if (!titel) throw new KisFout("Geef een titel. Zonder titel kan het document niet bewaard worden.");
  if (titel.length > MAX_DOC_TITEL) throw new KisFout(`De titel is te lang (maximaal ${MAX_DOC_TITEL} tekens).`);
  const omschrijving = (i.omschrijving ?? "").replace(/\r\n/g, "\n").trim() || null;
  if (omschrijving && omschrijving.length > MAX_DOC_OMSCHRIJVING) {
    throw new KisFout(`De omschrijving is te lang (maximaal ${MAX_DOC_OMSCHRIJVING} tekens).`);
  }
  const soort = (i.soort ?? "").trim() || "andere";
  if (!DOCUMENT_SOORTEN.some((s) => s.code === soort)) throw new KisFout("Onbekende soort document.");
  const hoofdstuk = (i.hoofdstuk ?? "").trim() || "bibliotheek";
  if (!DOCUMENT_HOOFDSTUKKEN.some((h) => h.code === hoofdstuk)) throw new KisFout("Onbekend hoofdstuk.");
  return {
    titel, omschrijving, soort: soort as DocumentSoort, hoofdstuk: hoofdstuk as DocumentHoofdstuk,
    vertrouwelijk: i.vertrouwelijk === true, herzienTegen: controleerDatum(i.herzienTegen, "Te herzien tegen"),
  };
}

export function controleerWijziging(tekst: string | null | undefined): string | null {
  const t = (tekst ?? "").replace(/\r\n/g, "\n").trim() || null;
  if (t && t.length > MAX_WIJZIGING) throw new KisFout(`De omschrijving van de wijziging is te lang (maximaal ${MAX_WIJZIGING} tekens).`);
  return t;
}

export function controleerVervalReden(tekst: string | null | undefined): string | null {
  const t = (tekst ?? "").replace(/\s+/g, " ").trim() || null;
  if (t && t.length > MAX_VERVAL_REDEN) throw new KisFout(`De reden is te lang (maximaal ${MAX_VERVAL_REDEN} tekens).`);
  return t;
}
