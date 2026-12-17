/**
 * Centrale lijst van KIS-hoofdstukken (modules).
 *
 * Eén bron voor navigatie en, vanaf stap 1, voor modulebeschikbaarheid per
 * abonnement. Status:
 * - "beschikbaar":  gebouwd en bruikbaar.
 * - "in_opbouw":    fase 1, nog niet gebouwd. Toont een duidelijke melding.
 * - "later":        fase 2, enkel voorzien in de structuur ("Later beschikbaar").
 */
export type ModuleStatus = "beschikbaar" | "in_opbouw" | "later";

export interface KisModule {
  slug: string;
  naam: string;
  fase: 1 | 2;
  status: ModuleStatus;
  /** Basismodule: altijd inbegrepen, los van abonnement (voorstel, te bevestigen). */
  basis: boolean;
  omschrijving: string;
}

export const MODULES: readonly KisModule[] = [
  { slug: "logboek", naam: "Logboek", fase: 1, status: "beschikbaar", basis: true,
    omschrijving: "Snelle invoer en centrale registratie van vaststellingen, ideeën, meldingen en vragen." },
  { slug: "bedrijfsprofiel", naam: "Bedrijfsprofiel", fase: 1, status: "beschikbaar", basis: true,
    omschrijving: "Bedrijfsgegevens, vestigingen, afdelingen, personen, rollen en preventieorganisatie." },
  { slug: "bibliotheek", naam: "Bibliotheek", fase: 1, status: "beschikbaar", basis: true,
    omschrijving: "Overzicht van alle documenten en sjablonen, met versies." },
  { slug: "agenda", naam: "Preventieagenda", fase: 1, status: "in_opbouw", basis: false,
    omschrijving: "Preventieactiviteiten en deadlines van acties." },
  { slug: "procedures", naam: "Procedures", fase: 1, status: "in_opbouw", basis: false,
    omschrijving: "Procedures uploaden of opstellen via sjablonen, met versiebeheer." },
  { slug: "audit", naam: "Interne audit", fase: 1, status: "beschikbaar", basis: true,
    omschrijving: "Compliance audit met een centrale checklijst per Codexboek; NOK wordt een actie voor GPP en JAP. Cyclus: concept, geopend, afgesloten." },
  { slug: "gpp-jap", naam: "Acties, GPP en JAP", fase: 1, status: "beschikbaar", basis: true,
    omschrijving: "Eén lijst van acties, met het globaal preventieplan en het jaaractieplan als plannen die naar dezelfde acties verwijzen." },
  { slug: "meldingen", naam: "Meldingen", fase: 1, status: "in_opbouw", basis: false,
    omschrijving: "Onveilige situaties, bijna-ongevallen, incidenten, EHBO en ongevallen." },
  { slug: "inspecties", naam: "Werkplekinspecties", fase: 1, status: "in_opbouw", basis: false,
    omschrijving: "Vaststellingen op de werkplek met foto's en maatregelvoorstellen." },
  { slug: "statistieken", naam: "Statistieken", fase: 1, status: "in_opbouw", basis: false,
    omschrijving: "Cijfers over registraties, zonder dubbeltellingen." },
  { slug: "kwalificaties", naam: "Kwalificaties", fase: 2, status: "later", basis: false,
    omschrijving: "Personeel, opleidingen en onboarding (optionele module)." },
  { slug: "vgm-overleg", naam: "VGM-overleg", fase: 2, status: "later", basis: false,
    omschrijving: "Kwartaalverslag, maandverslag, vergadering en directiebeoordeling." },
  { slug: "risicobeheer", naam: "Risicobeheer", fase: 2, status: "later", basis: false,
    omschrijving: "Risicoanalyses met instelbare methoden." },
  { slug: "toolbox", naam: "Toolbox", fase: 2, status: "later", basis: false,
    omschrijving: "Toolboxmeetings en -activiteiten." },
  { slug: "arbeidsmiddelen", naam: "Arbeidsmiddelen", fase: 2, status: "later", basis: false,
    omschrijving: "Preventiegerelateerde opvolging van arbeidsmiddelen." },
  { slug: "evaluatie", naam: "Evaluatie", fase: 2, status: "later", basis: false,
    omschrijving: "Evaluatie van het preventiebeleid." },
] as const;

export function vindModule(slug: string): KisModule | undefined {
  return MODULES.find((m) => m.slug === slug);
}

export function statusLabel(status: ModuleStatus): string {
  switch (status) {
    case "beschikbaar": return "Beschikbaar";
    case "in_opbouw": return "In opbouw";
    case "later": return "Later beschikbaar";
  }
}
