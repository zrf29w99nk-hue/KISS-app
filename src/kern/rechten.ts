/**
 * Rollen en rechten binnen één bedrijf.
 *
 * - Een rol is een bundel rechten en wordt per bedrijf toegekend (tabel toegang).
 * - Het abonnement (modules per bedrijf) staat hier los van: een recht op een
 *   module helpt niet als het bedrijf de module niet heeft.
 * - Elke controle gebeurt op de server, bij het tonen én bij elke wijziging.
 *
 * VOORSTEL (fundamentdocument §2, laag A): vier startrollen. Rechten voor latere
 * hoofdstukken worden toegevoegd wanneer die hoofdstukken gebouwd worden.
 */

export const ROLLEN = ["bedrijfsadmin", "consultant", "preventiemedewerker", "gebruiker"] as const;
export type Rol = (typeof ROLLEN)[number];

export const RECHTEN = [
  /** Bedrijfsprofiel en bedrijfsinstellingen openen en wijzigen. */
  "bedrijf.instellingen",
  /**
   * Bedrijfsprofiel bekijken: identiteit, vestigingen, afdelingen, personen en
   * hun rollen (stap 5). VOORSTEL: iedereen met toegang tot het bedrijf, ook de
   * werkcontactgegevens van personen (TE BEVESTIGEN door Rob). Wijzigen vraagt
   * "bedrijf.instellingen".
   */
  "bedrijfsprofiel.lezen",
  /** Gebruikers toegang geven, hun rol wijzigen of toegang intrekken. */
  "bedrijf.toegang_beheren",
  /** Logboekitems invoeren en bekijken, en de eigen items (zolang ze Nieuw zijn) aanvullen. */
  "logboek.invoeren",
  /**
   * Ook vertrouwelijke logboekitems van anderen zien.
   * BESLIST door Rob (2026-12-08): iedereen met toegang ziet alle logboekitems
   * van het bedrijf, behalve items die als vertrouwelijk gemarkeerd zijn; die
   * ziet enkel de auteur en wie dit recht heeft.
   */
  "logboek.vertrouwelijk_lezen",
  /** Alle logboekitems aanvullen; vanaf stap 4 ook verwerken en koppelen. */
  "logboek.verwerken",
  /**
   * Hoofdstukinstellingen van het logboek (archieftermijn).
   * BESLIST door Rob (2026-12-08): ook de preventiemedewerker mag dit.
   */
  "logboek.instellingen",
  /**
   * Categorielijst van het logboek beheren (stap 5).
   * BESLIST door Rob (2026-12-08): enkel bedrijfsadmin en gemachtigde consultant.
   */
  "logboek.categorieen",
  /** Technisch activiteitenlog bekijken (wie wijzigde wat). */
  "bedrijf.activiteitenlog",
  /** Bestanden opladen (bij logboekitems, dossiers, documenten). */
  "bestanden.opladen",
  /**
   * Alle bestanden van het bedrijf openen, ook die van anderen en verwijderde.
   * Zonder dit recht open je enkel je eigen bestanden; vanaf de volgende
   * hoofdstukken komt daar bij: bestanden van onderdelen die je mag zien.
   */
  "bestanden.alle_lezen",
  /**
   * Bibliotheek bekijken (stap 6). VOORSTEL: iedereen ziet de definitieve
   * versies van niet-vertrouwelijke documenten. Concepten, geschrapte versies
   * en vertrouwelijke documenten ziet enkel wie de bibliotheek beheert.
   */
  "bibliotheek.lezen",
  /**
   * Documenten opladen, nieuwe versies toevoegen, een concept definitief maken
   * of schrappen, gegevens wijzigen, laten vervallen (stap 6).
   * VOORSTEL: bedrijfsadmin, consultant en preventiemedewerker.
   */
  "bibliotheek.beheren",
  /**
   * Instellingen van de bibliotheek: de lijst met documentsoorten (stap 6 nazorg).
   * BESLIST door Rob (2026-12-14): soorten op maat van de klant. VOORSTEL: beheer
   * zoals de logboekcategorieën enkel door bedrijfsadmin en gemachtigde consultant.
   */
  "bibliotheek.instellingen",
] as const;
export type Recht = (typeof RECHTEN)[number];

const ROL_RECHTEN: Record<Rol, readonly Recht[]> = {
  bedrijfsadmin: RECHTEN,
  consultant: RECHTEN,
  preventiemedewerker: ["bedrijfsprofiel.lezen", "logboek.invoeren", "logboek.vertrouwelijk_lezen", "logboek.verwerken", "logboek.instellingen", "bestanden.opladen", "bestanden.alle_lezen", "bibliotheek.lezen", "bibliotheek.beheren"],
  gebruiker: ["bedrijfsprofiel.lezen", "logboek.invoeren", "bestanden.opladen", "bibliotheek.lezen"],
};

export const ROL_NAMEN: Record<Rol, string> = {
  bedrijfsadmin: "Bedrijfsadmin",
  consultant: "Consultant (met beheerrecht)",
  preventiemedewerker: "Preventiemedewerker",
  gebruiker: "Gebruiker",
};

export const ROL_UITLEG: Record<Rol, string> = {
  bedrijfsadmin: "Alles binnen dit bedrijf, ook instellingen, gebruikers en het technisch activiteitenlog.",
  consultant: "Zoals bedrijfsadmin, voor een externe consultant met expliciete toegang tot dit bedrijf.",
  preventiemedewerker: "Alle logboekitems zien (ook vertrouwelijke), aanvullen en verwerken, archieftermijn van het logboek beheren, bedrijfsprofiel bekijken, alle bestanden van het bedrijf openen, documenten in de bibliotheek beheren. Geen bedrijfsinstellingen.",
  gebruiker: "Logboekitems invoeren en bekijken (vertrouwelijke enkel de eigen), bestanden opladen, bedrijfsprofiel en definitieve documenten in de bibliotheek bekijken. Geen bedrijfsinstellingen.",
};

export function isRol(waarde: unknown): waarde is Rol {
  return typeof waarde === "string" && (ROLLEN as readonly string[]).includes(waarde);
}

export function rechtenVan(rol: Rol): readonly Recht[] {
  return ROL_RECHTEN[rol];
}

export function heeftRecht(rol: Rol, recht: Recht): boolean {
  return ROL_RECHTEN[rol].includes(recht);
}

/** Rollen die het bedrijf kunnen beheren. Er moet er altijd minstens één actief blijven. */
export function isBeheerrol(rol: Rol): boolean {
  return heeftRecht(rol, "bedrijf.toegang_beheren");
}
