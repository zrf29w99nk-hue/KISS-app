/**
 * Logboekregels zonder databank: ook bruikbaar in het scherm (bv. om de
 * categorieën te tonen of de grootte van bijlagen vooraf te controleren).
 * De server controleert alles opnieuw.
 */
import { KisFout } from "./fouten";

export const MAX_TITEL = 200;
export const MAX_TEKST = 20000;
/** VOORSTEL: maximaal aantal bijlagen per keer en samen. Elk bestand blijft maximaal 25 MB. */
export const MAX_BIJLAGEN = 10;
export const MAX_BIJLAGEN_SAMEN = 100 * 1024 * 1024;

/**
 * VOORSTEL: standaardcategorieën. In stap 4 worden ze per bedrijf instelbaar
 * (hoofdstukinstellingen). De code wordt bewaard, de naam is enkel weergave.
 */
export const CATEGORIEEN = [
  { code: "vaststelling", naam: "Vaststelling" },
  { code: "suggestie", naam: "Suggestie" },
  { code: "incident", naam: "Incident of ongeval" },
  { code: "melding", naam: "Melding" },
  { code: "vraag", naam: "Vraag" },
  { code: "agendapunt", naam: "Agendapunt" },
  { code: "andere", naam: "Andere" },
] as const;

export const STATUS_NAMEN: Record<string, string> = {
  nieuw: "Nieuw",
  in_verwerking: "In verwerking",
  verwerkt: "Verwerkt",
};

export function categorieNaam(code: string | null): string {
  if (!code) return "";
  return CATEGORIEEN.find((c) => c.code === code)?.naam ?? code;
}

/** Leesbaar nummer, bv. LB-2026-0042. */
export function logboekNummer(i: { jaar: number; volgnummer: number }): string {
  return `LB-${i.jaar}-${String(i.volgnummer).padStart(4, "0")}`;
}

export interface LogboekInvoer {
  titel: string;
  tekst?: string | null;
  categorie?: string | null;
  /** Enkel zichtbaar voor de auteur en voor verwerkers. Standaard niet vertrouwelijk. */
  vertrouwelijk?: boolean;
}

export interface GecontroleerdeInvoer { titel: string; tekst: string | null; categorie: string | null; vertrouwelijk: boolean }

/** Controleert en normaliseert de invoer. Gooit een KisFout met een duidelijke boodschap. */
export function controleerInvoer(invoer: LogboekInvoer): GecontroleerdeInvoer {
  const titel = (invoer.titel ?? "").replace(/\s+/g, " ").trim();
  if (!titel) throw new KisFout("Geef een titel. Zonder titel kan het item niet bewaard worden.");
  if (titel.length > MAX_TITEL) throw new KisFout(`De titel is te lang (maximaal ${MAX_TITEL} tekens).`);
  const tekst = (invoer.tekst ?? "").replace(/\r\n/g, "\n").trim() || null;
  if (tekst && tekst.length > MAX_TEKST) throw new KisFout(`De tekst is te lang (maximaal ${MAX_TEKST} tekens).`);
  const categorie = (invoer.categorie ?? "").trim() || null;
  if (categorie && !CATEGORIEEN.some((c) => c.code === categorie)) throw new KisFout("Onbekende categorie.");
  return { titel, tekst, categorie, vertrouwelijk: invoer.vertrouwelijk === true };
}

