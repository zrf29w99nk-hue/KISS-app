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

export const MAX_VERSIELABEL = 30;
export const MAX_SOORTEN = 40;
/** Soort die het tabblad Blanco sjablonen voedt; kan niet uitgeschakeld worden. */
export const SOORT_SJABLOON = "sjabloon";

/**
 * Basislijst van documentsoorten die elk bedrijf meekrijgt (de databank zet ze
 * klaar, migratie 0015). BESLIST door Rob (2026-12-14): elk bedrijf past de
 * lijst op maat aan (tabel document_soort). Deze lijst dient enkel als basis.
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

/** Een soort uit de lijst van het bedrijf. */
export interface Soort { code: string; naam: string; actief: boolean }

/** Naam van een soort in de lijst van het bedrijf; de code zelf als ze (onverwacht) ontbreekt. */
export function soortNaam(code: string, lijst: readonly Pick<Soort, "code" | "naam">[]): string {
  return lijst.find((s) => s.code === code)?.naam ?? code;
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

/** Weergave van een versie: "v2" of "v2 (rev. B)" met het eigen label van de klant. */
export function versieNaam(v: { versienummer: number; versielabel?: string | null }): string {
  return v.versielabel ? `v${v.versienummer} (${v.versielabel})` : `v${v.versienummer}`;
}

export function controleerVersielabel(tekst: string | null | undefined): string | null {
  const t = (tekst ?? "").replace(/\s+/g, " ").trim() || null;
  if (t && t.length > MAX_VERSIELABEL) throw new KisFout(`Het versielabel is te lang (maximaal ${MAX_VERSIELABEL} tekens).`);
  return t;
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
  titel: string; omschrijving: string | null; soort: string; hoofdstuk: DocumentHoofdstuk;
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
  // Of de soort bestaat en actief is, controleert de databank (lijst per bedrijf).
  if (!/^[a-z0-9_]{1,40}$/.test(soort)) throw new KisFout("Onbekende soort document.");
  const hoofdstuk = (i.hoofdstuk ?? "").trim() || "bibliotheek";
  if (!DOCUMENT_HOOFDSTUKKEN.some((h) => h.code === hoofdstuk)) throw new KisFout("Onbekend hoofdstuk.");
  return {
    titel, omschrijving, soort, hoofdstuk: hoofdstuk as DocumentHoofdstuk,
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
