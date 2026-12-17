/**
 * Rollen, moduleniveaus en rechten binnen één bedrijf.
 *
 * BESLIST door Rob (2026-12-14): vereenvoudigd rechtenmodel.
 * - Twee rollen per bedrijf: admin (automatisch alle rechten) en gebruiker.
 *   Iedereen is gebruiker tot hij of zij als admin aangeduid wordt; ook een
 *   externe consultant is gewoon admin of gebruiker.
 * - Per gebruiker per module een niveau: geen (niet zichtbaar), zien of bewerken.
 * - Snelle invoer in het logboek kan altijd, voor iedereen.
 * - Vertrouwelijke gegevens: enkel admin (en de auteur van een eigen item).
 * - Instellingen van een module (categorieën, soorten, termijnen): enkel admin.
 *
 * Het abonnement (modules per bedrijf) staat hier los van: een niveau op een
 * module helpt niet als het bedrijf de module niet heeft.
 * Elke controle gebeurt op de server, bij het tonen én bij elke wijziging.
 */

export const ROLLEN = ["admin", "gebruiker"] as const;
export type Rol = (typeof ROLLEN)[number];

export const NIVEAUS = ["geen", "zien", "bewerken"] as const;
export type Niveau = (typeof NIVEAUS)[number];

/** Niveau voor een module zonder eigen instelling bij die gebruiker (standaardinstelling). */
export const STANDAARD_NIVEAU: Niveau = "zien";

export const RECHTEN = [
  /** Bedrijfsinstellingen openen en wijzigen (enkel admin). */
  "bedrijf.instellingen",
  /** Gebruikers toegang geven, rol en moduleniveaus wijzigen, toegang intrekken (enkel admin). */
  "bedrijf.toegang_beheren",
  /** Technisch activiteitenlog bekijken (enkel admin). */
  "bedrijf.activiteitenlog",
  /** Bedrijfsprofiel bekijken (module bedrijfsprofiel: zien). */
  "bedrijfsprofiel.lezen",
  /** Bedrijfsprofiel wijzigen: identiteit, NACE, eenheden, personen, rollen (module bedrijfsprofiel: bewerken). */
  "bedrijfsprofiel.wijzigen",
  /** Snelle invoer: een logboekitem invoeren en de eigen items bekijken en aanvullen zolang ze Nieuw zijn. Altijd. */
  "logboek.invoeren",
  /** Logboeklijst en items van anderen bekijken (module logboek: zien). */
  "logboek.lezen",
  /** Alle items aanvullen, verwerken, koppelen, archiveren, verwijderen, jaarcijfers (module logboek: bewerken). */
  "logboek.verwerken",
  /** Archieftermijn van het logboek (enkel admin). */
  "logboek.instellingen",
  /** Categorielijst van het logboek (enkel admin). */
  "logboek.categorieen",
  /**
   * Vertrouwelijke gegevens van anderen: vertrouwelijke logboekitems en
   * documenten, later ongevalsdetails. BESLIST door Rob (2026-12-14): enkel admin,
   * geen apart vinkje voor gewone gebruikers.
   */
  "vertrouwelijk.lezen",
  /** Bestanden opladen bij een item of document dat je mag invoeren of bewerken. Altijd. */
  "bestanden.opladen",
  /** Alle bestanden van het bedrijf openen, ook die van anderen en verwijderde (enkel admin). */
  "bestanden.alle_lezen",
  /** Geldende versies van niet-vertrouwelijke documenten bekijken (module bibliotheek: zien). */
  "bibliotheek.lezen",
  /** Documenten en versies beheren, ook concepten en oudere versies zien (module bibliotheek: bewerken). */
  "bibliotheek.beheren",
  /** Documentsoorten van de bibliotheek (enkel admin). */
  "bibliotheek.instellingen",
  /** Acties, GPP en JAP bekijken (module gpp-jap: zien). */
  "acties.lezen",
  /** Acties aanmaken, wijzigen, plannen, schrappen; plannen aanmaken en vaststellen (module gpp-jap: bewerken). */
  "acties.beheren",
  /** Domeinlijst van de acties (enkel admin). */
  "acties.instellingen",
  /** Interne audits bekijken (module audit: zien). */
  "audit.lezen",
  /**
   * Audits voorbereiden, openen, beoordelen, afsluiten en heropenen; acties maken
   * of koppelen vanuit een audit, ook zonder bewerkrecht op GPP en JAP
   * (BESLIST Rob, 16/12/2026) (module audit: bewerken).
   */
  "audit.beheren",
  /** Eigen eisen van het bedrijf voor de audit (enkel admin). */
  "audit.instellingen",
  /**
   * Mijn taken: de acties waarvoor je zelf verantwoordelijk bent bekijken en
   * opvolgen (voortgang, status tot afgehandeld), ook zonder niveau op de
   * module. BESLIST door Rob (2026-12-14). Altijd.
   */
  "taken.eigen",
] as const;
export type Recht = (typeof RECHTEN)[number];

/** Rechten die elke gebruiker heeft, los van de moduleniveaus. */
const BASISRECHTEN: readonly Recht[] = ["logboek.invoeren", "bestanden.opladen", "taken.eigen"];

/** Welke rechten een moduleniveau geeft. "bewerken" omvat "zien". */
const MODULE_RECHTEN: Record<string, { zien: readonly Recht[]; bewerken: readonly Recht[] }> = {
  logboek: { zien: ["logboek.lezen"], bewerken: ["logboek.verwerken"] },
  bedrijfsprofiel: { zien: ["bedrijfsprofiel.lezen"], bewerken: ["bedrijfsprofiel.wijzigen"] },
  bibliotheek: { zien: ["bibliotheek.lezen"], bewerken: ["bibliotheek.beheren"] },
  "gpp-jap": { zien: ["acties.lezen"], bewerken: ["acties.beheren"] },
  audit: { zien: ["audit.lezen"], bewerken: ["audit.beheren"] },
};

export const ROL_NAMEN: Record<Rol, string> = {
  admin: "Admin",
  gebruiker: "Gebruiker",
};

/** Namen van de rollen van vóór 14/12/2026, voor de historiek in het activiteitenlog. */
const OUDE_ROL_NAMEN: Record<string, string> = {
  bedrijfsadmin: "Bedrijfsadmin (oud)",
  consultant: "Consultant (oud)",
  preventiemedewerker: "Preventiemedewerker (oud)",
};

export const ROL_UITLEG: Record<Rol, string> = {
  admin: "Alle rechten in dit bedrijf: alle modules zien en bewerken, vertrouwelijke gegevens, instellingen, gebruikers en het technisch activiteitenlog.",
  gebruiker: "Kan altijd snel een logboekitem invoeren. Ziet of bewerkt verder enkel de modules die een admin per gebruiker aanzet. Geen vertrouwelijke gegevens van anderen en geen instellingen.",
};

export const NIVEAU_NAMEN: Record<Niveau, string> = {
  geen: "Niet zichtbaar",
  zien: "Bekijken",
  bewerken: "Bewerken",
};

export function isRol(waarde: unknown): waarde is Rol {
  return typeof waarde === "string" && (ROLLEN as readonly string[]).includes(waarde);
}

export function isNiveau(waarde: unknown): waarde is Niveau {
  return typeof waarde === "string" && (NIVEAUS as readonly string[]).includes(waarde);
}

export function rolNaam(rol: unknown): string {
  if (isRol(rol)) return ROL_NAMEN[rol];
  return OUDE_ROL_NAMEN[String(rol)] ?? String(rol);
}

/** Het niveau van een gebruiker voor een module. Admin heeft altijd "bewerken". */
export function niveauVoor(rol: Rol, niveaus: Readonly<Record<string, Niveau>>, slug: string): Niveau {
  if (rol === "admin") return "bewerken";
  return niveaus[slug] ?? STANDAARD_NIVEAU;
}

/** Rekent de rechten uit rol en moduleniveaus. Pure functie, zonder databank. */
export function berekenRechten(rol: Rol, niveaus: Readonly<Record<string, Niveau>>): readonly Recht[] {
  if (rol === "admin") return RECHTEN;
  const rechten = new Set<Recht>(BASISRECHTEN);
  for (const [slug, r] of Object.entries(MODULE_RECHTEN)) {
    const n = niveauVoor(rol, niveaus, slug);
    if (n === "zien" || n === "bewerken") r.zien.forEach((x) => rechten.add(x));
    if (n === "bewerken") r.bewerken.forEach((x) => rechten.add(x));
  }
  return RECHTEN.filter((x) => rechten.has(x));
}

export function heeftRecht(houder: { readonly rechten: readonly Recht[] }, recht: Recht): boolean {
  return houder.rechten.includes(recht);
}
