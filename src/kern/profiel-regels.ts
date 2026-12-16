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
 * de preventieorganisatie en de noodorganisatie (stap 7) tonen dezelfde
 * toewijzingen (geen nieuwe invoer).
 *
 * Stap 7 (BESLIST door Rob, 2026-12-14): "eerste interventieploeg" is
 * opgesplitst in brandbestrijding, evacuatie en coördinator noodplan. De oude
 * rol blijft zichtbaar bij bestaande toewijzingen ("vervallen"), maar kan niet
 * meer nieuw toegekend worden (ook de databank weigert dat).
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
  { code: "brandbestrijding", naam: "Brandbestrijding (eerste interventie)", groep: "nood" },
  { code: "evacuatie", naam: "Evacuatie (verantwoordelijke of begeleider)", groep: "nood" },
  { code: "coordinator_noodplan", naam: "Coördinator noodplan", groep: "nood" },
  { code: "interventieploeg", naam: "Lid eerste interventieploeg (brand, evacuatie)", groep: "nood", vervallen: true },
  { code: "contactpersoon", naam: "Contactpersoon", groep: "overig" },
  { code: "andere", naam: "Andere rol", groep: "overig" },
] as const satisfies readonly { code: string; naam: string; groep: RolGroep; vervallen?: boolean }[];
export type PersoonRol = (typeof PERSOON_ROLLEN)[number]["code"];

export function vindPersoonRol(code: string) {
  return PERSOON_ROLLEN.find((r) => r.code === code);
}

/** Kan deze rol nog nieuw toegekend worden? (Niet bij een vervallen rol.) */
export function isToekenbareRol(code: string): boolean {
  const r = vindPersoonRol(code);
  return !!r && !("vervallen" in r && r.vervallen);
}

/** Rollen die in een keuzelijst voor een nieuwe toewijzing mogen staan. */
export const TOEKENBARE_ROLLEN = PERSOON_ROLLEN.filter((r) => isToekenbareRol(r.code));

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

/* ---------------- Stap 7: externe organisaties ---------------- */

/**
 * VOORSTEL (BESLIST als startlijst door Rob, 2026-12-14): soorten externe
 * organisaties. Hulplijst, geen wettelijke opsomming (TE VALIDEREN).
 */
export const EXTERNE_SOORTEN = [
  { code: "edpbw", naam: "Externe dienst voor preventie en bescherming (EDPBW)" },
  { code: "edtc", naam: "Externe dienst voor technische controles" },
  { code: "verzekeraar_ao", naam: "Verzekeraar arbeidsongevallen" },
  { code: "sociaal_secretariaat", naam: "Sociaal secretariaat" },
  { code: "hulpdienstenzone", naam: "Hulpverleningszone / brandweer" },
  { code: "andere", naam: "Andere" },
] as const;
export type ExterneSoort = (typeof EXTERNE_SOORTEN)[number]["code"];

export function externeSoortNaam(code: string): string {
  return EXTERNE_SOORTEN.find((s) => s.code === code)?.naam ?? code;
}

/** VOORSTEL: rollen van contactpersonen bij een externe organisatie (TE VALIDEREN). */
export const EXTERNE_ROLLEN = [
  { code: "preventieadviseur", naam: "Preventieadviseur" },
  { code: "arbeidsarts", naam: "Arbeidsarts" },
  { code: "dossierbeheerder", naam: "Accountbeheerder of dossierbeheerder" },
  { code: "contactpersoon", naam: "Contactpersoon" },
  { code: "andere", naam: "Andere rol" },
] as const;
export type ExterneRol = (typeof EXTERNE_ROLLEN)[number]["code"];

export function externeRolNaam(code: string, omschrijving?: string | null): string {
  const r = EXTERNE_ROLLEN.find((x) => x.code === code);
  if (!r) return code;
  if (code === "andere") return omschrijving || r.naam;
  return omschrijving ? `${r.naam} (${omschrijving})` : r.naam;
}

/* ---------------- Stap 7: huisstijl en logo ---------------- */

/** Huisstijlkleur als #rrggbb (kleine letters), of null bij lege invoer. */
export function normaliseerKleur(invoer: string | null | undefined): string | null {
  const k = (invoer ?? "").trim().toLowerCase();
  if (!k) return null;
  const metHekje = k.startsWith("#") ? k : `#${k}`;
  if (/^#[0-9a-f]{3}$/.test(metHekje)) return `#${metHekje.slice(1).split("").map((c) => c + c).join("")}`;
  if (!/^#[0-9a-f]{6}$/.test(metHekje)) throw new KisFout("Geef een kleur als #rrggbb, bv. #1f6f8b.");
  return metHekje;
}

/** VOORSTEL: maximale grootte van een logo. Enkel PNG of JPG (geen SVG: kan code bevatten). */
export const LOGO_MAX_GROOTTE = 2 * 1024 * 1024;
export const LOGO_EXTENSIES = ["png", "jpg", "jpeg"] as const;

/** Controleert naam en grootte van een logo (de inhoud controleert de bestandsmodule). */
export function controleerLogo(naam: string, grootte: number) {
  const ext = naam.includes(".") ? naam.split(".").pop()!.toLowerCase() : "";
  if (!(LOGO_EXTENSIES as readonly string[]).includes(ext)) throw new KisFout("Een logo is een PNG- of JPG-bestand.");
  if (grootte === 0) throw new KisFout("Het logobestand is leeg.");
  if (grootte > LOGO_MAX_GROOTTE) throw new KisFout(`Het logo is te groot (maximaal ${LOGO_MAX_GROOTTE / 1024 / 1024} MB).`);
}

/* ---------------- Stap 7: organigram ---------------- */

export interface OrganigramPersoon { id: string; rapporteertAanId: string | null }

/**
 * Bouwt het organigram uit de expliciete relatie "rapporteert aan" (nooit
 * afgeleid uit functietitels). Wortels: personen zonder (zichtbare)
 * leidinggevende die zelf medewerkers hebben. "Nog niet ingedeeld": personen
 * zonder leidinggevende én zonder medewerkers.
 */
export function bouwOrganigram<T extends OrganigramPersoon>(personen: T[]) {
  const ids = new Set(personen.map((p) => p.id));
  const kinderen = new Map<string, T[]>();
  for (const p of personen) {
    if (p.rapporteertAanId && ids.has(p.rapporteertAanId) && p.rapporteertAanId !== p.id) {
      kinderen.set(p.rapporteertAanId, [...(kinderen.get(p.rapporteertAanId) ?? []), p]);
    }
  }
  const zonderLeiding = personen.filter((p) => !p.rapporteertAanId || !ids.has(p.rapporteertAanId) || p.rapporteertAanId === p.id);
  const wortels = zonderLeiding.filter((p) => (kinderen.get(p.id)?.length ?? 0) > 0);
  const nietIngedeeld = zonderLeiding.filter((p) => (kinderen.get(p.id)?.length ?? 0) === 0);
  type Knoop = { persoon: T; medewerkers: Knoop[] };
  const bezocht = new Set<string>();
  const bouw = (p: T): Knoop => {
    bezocht.add(p.id);
    return { persoon: p, medewerkers: (kinderen.get(p.id) ?? []).filter((k) => !bezocht.has(k.id)).map(bouw) };
  };
  const bomen = wortels.map(bouw);
  // Veiligheidsnet: wie in een kring zit (kan de databank niet, maar toch) komt niet stil verloren.
  const verloren = personen.filter((p) => !bezocht.has(p.id) && !nietIngedeeld.includes(p));
  return { bomen, nietIngedeeld: [...nietIngedeeld, ...verloren] };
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

/* ------------------------------------------------------------------ */
/* Kenmerken voor de beschrijving van de organisatie (GPP/JAP)          */
/* ------------------------------------------------------------------ */

/** Categorie van de onderneming (Codex boek II, titel 1). TE VALIDEREN: KIS berekent ze niet. */
export const CATEGORIEEN_ONDERNEMING = [
  { code: "A", naam: "Groep A" },
  { code: "B", naam: "Groep B" },
  { code: "C", naam: "Groep C" },
  { code: "D", naam: "Groep D" },
] as const;

/** Opleidingsniveau van de interne preventieadviseur. TE VALIDEREN. */
export const IPA_OPLEIDINGSNIVEAUS = [
  { code: "geen", naam: "Geen specifieke vorming" },
  { code: "basisvorming", naam: "Basisvorming" },
  { code: "niveau_2", naam: "Aanvullende vorming niveau II" },
  { code: "niveau_1", naam: "Aanvullende vorming niveau I" },
] as const;

export function categorieNaam(code: string | null | undefined): string | null {
  return code ? CATEGORIEEN_ONDERNEMING.find((c) => c.code === code)?.naam ?? code : null;
}
export function opleidingsniveauNaam(code: string | null | undefined): string | null {
  return code ? IPA_OPLEIDINGSNIVEAUS.find((c) => c.code === code)?.naam ?? code : null;
}

export function controleerKenmerken(i: { aantalWerknemers?: string | number | null; categorieOnderneming?: string | null; ipaOpleidingsniveau?: string | null }) {
  const t = String(i.aantalWerknemers ?? "").replace(/[.\s]/g, "").trim();
  const aantal = t ? Number(t) : null;
  if (aantal !== null && (!Number.isInteger(aantal) || aantal < 0 || aantal > 1000000)) throw new KisFout("Geef het aantal werknemers als geheel getal.");
  const cat = (i.categorieOnderneming ?? "").trim();
  if (cat && !CATEGORIEEN_ONDERNEMING.some((c) => c.code === cat)) throw new KisFout("Onbekende categorie.");
  const niv = (i.ipaOpleidingsniveau ?? "").trim();
  if (niv && !IPA_OPLEIDINGSNIVEAUS.some((c) => c.code === niv)) throw new KisFout("Onbekend opleidingsniveau.");
  return { aantalWerknemers: aantal, categorieOnderneming: cat || null, ipaOpleidingsniveau: niv || null };
}
