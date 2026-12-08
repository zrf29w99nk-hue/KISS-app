/**
 * Regels van het bedrijfsprofiel (stap 5) zonder databank: ook bruikbaar in
 * het scherm. De server controleert alles opnieuw.
 *
 * Belangrijk: KIS legt hier geen wettelijke verplichtingen vast. De lijsten
 * (vennootschapsvormen, rollen) zijn een VOORSTEL om invoer te vergemakkelijken
 * en moeten inhoudelijk gevalideerd worden. KIS beweert nergens dat een
 * bedrijf "in orde" is omdat een rol ingevuld is.
 */
import { KisFout } from "./fouten";

/* ---------------- Bedrijfsidentiteit ---------------- */

/** VOORSTEL: gangbare rechtsvormen (WVV en verenigingen). "Andere" laat vrije tekst toe. */
export const VENNOOTSCHAPSVORMEN = [
  "BV", "NV", "CV", "VOF", "CommV", "Maatschap", "Eenmanszaak (natuurlijk persoon)", "VZW", "IVZW", "Stichting",
  "Publiekrechtelijke rechtspersoon", "Buitenlandse onderneming",
] as const;

/**
 * Belgisch ondernemingsnummer (KBO), basis van het btw-nummer: 10 cijfers,
 * beginnend met 0 of 1, de laatste twee cijfers zijn een controlegetal
 * (97 min de rest van de eerste acht cijfers bij deling door 97).
 * Aanvaardt "BE 0123.456.749", "0123456749" en "123456749" (oud, 9 cijfers).
 * Geeft de 10 cijfers terug, of null bij lege invoer.
 */
export function normaliseerOndernemingsnummer(invoer: string | null | undefined): string | null {
  const ruw = (invoer ?? "").trim();
  if (!ruw) return null;
  let cijfers = ruw.replace(/^BE/i, "").replace(/[\s.\-/]/g, "");
  if (/^\d{9}$/.test(cijfers)) cijfers = "0" + cijfers;
  if (!/^[01]\d{9}$/.test(cijfers)) {
    throw new KisFout("Een Belgisch ondernemingsnummer heeft 10 cijfers en begint met 0 of 1 (bv. 0123.456.749).");
  }
  const controle = 97 - (Number(cijfers.slice(0, 8)) % 97);
  if (controle !== Number(cijfers.slice(8))) {
    throw new KisFout("Dit ondernemingsnummer klopt niet (controlegetal). Controleer het nummer in de KBO.");
  }
  return cijfers;
}

/** Weergave: 0123.456.749 */
export function toonOndernemingsnummer(n: string | null): string {
  if (!n) return "";
  return `${n.slice(0, 4)}.${n.slice(4, 7)}.${n.slice(7)}`;
}

/**
 * NACE-BEL-code. KIS controleert enkel de vorm (2 tot 5 cijfers), niet of de
 * code in de officiële lijst (NACE-BEL 2025) voorkomt: die lijst zit niet in
 * KIS. TE VALIDEREN: eventueel later de officiële lijst inladen.
 * Geeft de code terug als "43.210" (of "43", "43.2", ...).
 */
export function normaliseerNace(invoer: string): string {
  const c = (invoer ?? "").replace(/[\s.]/g, "");
  if (!/^\d{2,5}$/.test(c)) throw new KisFout("Een NACE-code bestaat uit 2 tot 5 cijfers, bv. 43.210.");
  return c.length <= 2 ? c : `${c.slice(0, 2)}.${c.slice(2)}`;
}

export function optioneleTekst(waarde: string | null | undefined, veld: string, max = 200): string | null {
  const t = (waarde ?? "").replace(/\r\n/g, "\n").trim();
  if (!t) return null;
  if (t.length > max) throw new KisFout(`${veld} is te lang (maximaal ${max} tekens).`);
  return t;
}

export function verplichteTekst(waarde: string | null | undefined, veld: string, max = 200): string {
  const t = optioneleTekst(waarde, veld, max);
  if (!t) throw new KisFout(`${veld} is verplicht.`);
  return t;
}

export function optioneleEmail(waarde: string | null | undefined): string | null {
  const e = (waarde ?? "").trim().toLowerCase();
  if (!e) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new KisFout("Dit e-mailadres is niet geldig.");
  return e;
}

export function optioneleWebsite(waarde: string | null | undefined): string | null {
  const w = optioneleTekst(waarde, "Website", 300);
  if (!w) return null;
  const metSchema = /^https?:\/\//i.test(w) ? w : `https://${w}`;
  try {
    const u = new URL(metSchema);
    if (!u.hostname.includes(".")) throw new Error();
    return metSchema;
  } catch {
    throw new KisFout("Deze website is niet geldig.");
  }
}

/* ---------------- Organisatie-eenheden ---------------- */

export const EENHEID_SOORTEN = ["vestiging", "afdeling"] as const;
export type EenheidSoort = (typeof EENHEID_SOORTEN)[number];
export const EENHEID_NAMEN: Record<EenheidSoort, string> = { vestiging: "Vestiging", afdeling: "Afdeling" };

/* ---------------- Rollen van personen ---------------- */

/**
 * VOORSTEL: rollen die een persoon in het bedrijf kan vervullen. Dit is een
 * hulplijst voor het profiel, geen opsomming van wettelijke verplichtingen.
 * Welke rollen verplicht zijn, onder welke voorwaarden en met welke
 * opleiding, legt KIS niet vast (TE VALIDEREN door de preventieadviseur).
 *
 * Groepen: de plaats waar de rol in het profiel verschijnt. De schermen voor
 * de preventieorganisatie en de noodorganisatie volgen in stap 7 en tonen
 * dezelfde toewijzingen (geen nieuwe invoer).
 */
export const ROL_GROEPEN = [
  { code: "leiding", naam: "Leiding en management" },
  { code: "preventie", naam: "Interne preventieorganisatie" },
  { code: "nood", naam: "Noodorganisatie en eerste hulp" },
  { code: "overig", naam: "Andere rollen" },
] as const;
export type RolGroep = (typeof ROL_GROEPEN)[number]["code"];

export const PERSOON_ROLLEN = [
  { code: "zaakvoerder", naam: "Zaakvoerder", groep: "leiding" },
  { code: "bestuurder", naam: "Bestuurder", groep: "leiding" },
  { code: "directie", naam: "Lid van directie of management", groep: "leiding" },
  { code: "leidinggevende", naam: "Leidinggevende (hiërarchische lijn)", groep: "leiding" },
  { code: "interne_preventieadviseur", naam: "Interne preventieadviseur", groep: "preventie" },
  { code: "vertrouwenspersoon", naam: "Vertrouwenspersoon", groep: "preventie" },
  { code: "lid_cpbw", naam: "Lid comité PBW", groep: "preventie" },
  { code: "hulpverlener", naam: "Hulpverlener (eerste hulp)", groep: "nood" },
  { code: "interventieploeg", naam: "Lid eerste interventieploeg (brand, evacuatie)", groep: "nood" },
  { code: "contactpersoon", naam: "Contactpersoon", groep: "overig" },
  { code: "andere", naam: "Andere rol", groep: "overig" },
] as const satisfies readonly { code: string; naam: string; groep: RolGroep }[];
export type PersoonRol = (typeof PERSOON_ROLLEN)[number]["code"];

export function vindPersoonRol(code: string) {
  return PERSOON_ROLLEN.find((r) => r.code === code);
}

export function rolNaam(code: string, omschrijving?: string | null): string {
  const r = vindPersoonRol(code);
  if (!r) return code;
  if (code === "andere") return omschrijving || r.naam;
  return omschrijving ? `${r.naam} (${omschrijving})` : r.naam;
}

/** Datum als JJJJ-MM-DD in Belgische tijd. */
export function vandaag(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
}

export function controleerDatum(waarde: string | null | undefined, veld: string): string | null {
  const d = (waarde ?? "").trim();
  if (!d) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d + "T00:00:00Z"))) throw new KisFout(`${veld} is geen geldige datum.`);
  return d;
}

/** Een toewijzing is actief op datum d als van <= d en (tot leeg of tot >= d). */
export function isActieveToewijzing(t: { van: string; tot: string | null }, d = vandaag()): boolean {
  return t.van <= d && (t.tot === null || t.tot >= d);
}

/* ---------------- Logboekcategorieën ---------------- */

export const MAX_CATEGORIEEN = 30;

/** Code voor een nieuwe eigen categorie: kleine letters, cijfers en underscores, uit de naam afgeleid. */
export function categorieCode(naam: string, bestaand: Iterable<string>): string {
  const basis = naam.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "categorie";
  const set = new Set(bestaand);
  if (!set.has(basis)) return basis;
  for (let i = 2; ; i++) if (!set.has(`${basis}_${i}`)) return `${basis}_${i}`;
}
