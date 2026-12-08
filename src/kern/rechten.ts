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
  /** Gebruikers toegang geven, hun rol wijzigen of toegang intrekken. */
  "bedrijf.toegang_beheren",
  /** Logboekitems invoeren, en de eigen items bekijken en (zolang ze Nieuw zijn) aanvullen. */
  "logboek.invoeren",
  /**
   * Alle logboekitems van het bedrijf zien, niet enkel de eigen.
   * VOORSTEL (fundament §5 vraag 4): een gewone gebruiker ziet enkel eigen items,
   * omdat snelle invoer gevoelige details kan bevatten (bv. een ongeval).
   */
  "logboek.alle_lezen",
  /** Alle logboekitems aanvullen; vanaf stap 4 ook verwerken en koppelen. */
  "logboek.verwerken",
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
] as const;
export type Recht = (typeof RECHTEN)[number];

const ROL_RECHTEN: Record<Rol, readonly Recht[]> = {
  bedrijfsadmin: RECHTEN,
  consultant: RECHTEN,
  preventiemedewerker: ["logboek.invoeren", "logboek.alle_lezen", "logboek.verwerken", "bestanden.opladen", "bestanden.alle_lezen"],
  gebruiker: ["logboek.invoeren", "bestanden.opladen"],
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
  preventiemedewerker: "Alle logboekitems zien, aanvullen en verwerken, alle bestanden van het bedrijf openen. Geen bedrijfsinstellingen.",
  gebruiker: "Logboekitems invoeren en bestanden opladen. Ziet enkel eigen logboekitems en bestanden. Geen bedrijfsinstellingen.",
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
