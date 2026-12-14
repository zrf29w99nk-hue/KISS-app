/**
 * Bedrijfsprofiel deel II (stap 7, BESLIST door Rob 2026-12-14):
 * huisstijl en logo, praktische noodgegevens, externe organisaties met hun
 * contactpersonen, beleidsverklaring en de gegevens voor preventieorganisatie,
 * noodorganisatie en organigram.
 *
 * Regels:
 * - Rechten zoals deel I: bekijken met "bedrijfsprofiel.lezen", wijzigen met
 *   "bedrijfsprofiel.wijzigen". De beleidsverklaring is een document uit de
 *   bibliotheek en volgt de rechten van de bibliotheek.
 * - Preventie- en noodorganisatie tonen de bestaande roltoewijzingen (geen
 *   nieuwe invoer, geen kopie).
 * - Niets wordt verwijderd: externe organisaties en contacten krijgen een
 *   einddatum, een vervangen logo blijft als bestand bewaard. Het technisch
 *   activiteitenlog bewaart elke wijziging.
 * - KIS beoordeelt niet of een bedrijf wettelijk in orde is.
 *
 * Elke functie controleert zelf de rechten; schermen roepen enkel deze functies aan.
 */
import { and, asc, desc, eq, isNull, or, gte, sql } from "drizzle-orm";
import { type Tx } from "@/db";
import { bedrijf, bestand, bestandGebruik, document, externeContact, externeOrganisatie, organisatieEenheid, persoon } from "@/db/schema";
import { KisFout, type BedrijfsContext } from "./toegang";
import { binnen as binnenDeel1, vereisLezen, vereisWijzigen, vertaal as vertaalDeel1 } from "./bedrijfsprofiel";
import { metNieuweBestanden, registreerGebruikInTx, type NieuwBestand } from "./bestanden";
import {
  controleerDatum, controleerLogo, EXTERNE_ROLLEN, EXTERNE_SOORTEN, normaliseerKleur, normaliseerOndernemingsnummer,
  optioneleEmail, optioneleTekst, optioneleWebsite, vandaag, verplichteTekst,
} from "./profiel-regels";
import { heeftRecht } from "./rechten";
import { haalDocument, maakDocument, voegVersieToe, type VersieOpties } from "./documenten";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Soort eigenaar in bestand_gebruik voor het logo (eigenaar-id = bedrijf-id). */
export const EIGENAAR_LOGO = "bedrijf_logo";
/** Documentsoort van de beleidsverklaring (basislijst stap 6). */
export const SOORT_BELEIDSVERKLARING = "beleidsverklaring";

function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  const regels: [string, string][] = [
    ["KIS_LOGO_ONGELDIG", "Een logo is een PNG- of JPG-bestand van dit bedrijf."],
    ["KIS_ORGANISATIE_BEEINDIGD", "Deze externe organisatie is beëindigd. Voeg geen nieuwe contactpersonen meer toe."],
    ["externe_organisatie_periode", "De einddatum ligt vóór de begindatum."],
    ["externe_contact_periode", "De einddatum ligt vóór de begindatum."],
    ["externe_contact_organisatie_fk", "Onbekende externe organisatie."],
    ["organisatie_eenheid_nood_enkel_vestiging", "Noodgegevens horen bij een vestiging, niet bij een afdeling."],
  ];
  for (const [code, boodschap] of regels) if (t.includes(code)) throw new KisFout(boodschap);
  return vertaalDeel1(e);
}

function binnen<T>(ctx: BedrijfsContext, werk: (tx: Tx) => Promise<T>): Promise<T> {
  return binnenDeel1(ctx, werk).catch(vertaal);
}

/* ------------------------------------------------------------------ */
/* Huisstijl en logo                                                   */
/* ------------------------------------------------------------------ */

export async function wijzigHuisstijlKleur(ctx: BedrijfsContext, kleur: string | null) {
  vereisWijzigen(ctx);
  const k = normaliseerKleur(kleur);
  await binnen(ctx, (tx) =>
    tx.update(bedrijf).set({ huisstijlKleur: k, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(bedrijf.id, ctx.bedrijf.id)));
}

/** Beëindigt het gebruik van het huidige logo-bestand (het bestand zelf blijft bewaard). */
async function beeindigLogoGebruik(tx: Tx, ctx: BedrijfsContext) {
  await tx.update(bestandGebruik).set({ beeindigdOp: new Date(), beeindigdDoor: ctx.gebruiker.id })
    .where(and(eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), eq(bestandGebruik.eigenaarType, EIGENAAR_LOGO),
      eq(bestandGebruik.eigenaarId, ctx.bedrijf.id), isNull(bestandGebruik.beeindigdOp)));
}

/**
 * Nieuw logo (PNG of JPG, max. 2 MB). Bestand en koppeling worden samen
 * bewaard of helemaal niet. Het vorige logo blijft als bestand bewaard.
 */
export async function bewaarLogo(ctx: BedrijfsContext, invoer: NieuwBestand | null) {
  vereisWijzigen(ctx);
  if (!invoer) throw new KisFout("Kies een logobestand (PNG of JPG).");
  controleerLogo(invoer.naam, invoer.inhoud.byteLength);
  await metNieuweBestanden(ctx, [invoer], async (tx, [bestandId]) => {
    await beeindigLogoGebruik(tx, ctx);
    await tx.update(bedrijf).set({ logoBestandId: bestandId, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(eq(bedrijf.id, ctx.bedrijf.id));
    await registreerGebruikInTx(tx, ctx, bestandId, EIGENAAR_LOGO, ctx.bedrijf.id);
  }).catch(vertaal);
}

/** Logo weghalen (geen logo meer tonen). Het bestand blijft bewaard. */
export async function verwijderLogo(ctx: BedrijfsContext) {
  vereisWijzigen(ctx);
  await binnen(ctx, async (tx) => {
    await tx.update(bedrijf).set({ logoBestandId: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(eq(bedrijf.id, ctx.bedrijf.id));
    await beeindigLogoGebruik(tx, ctx);
  });
}

/** Huidige huisstijl: kleur en logo (met naam en grootte). */
export async function leesHuisstijl(ctx: BedrijfsContext) {
  vereisLezen(ctx);
  return binnen(ctx, async (tx) => {
    const [b] = await tx.select({ kleur: bedrijf.huisstijlKleur, logoBestandId: bedrijf.logoBestandId }).from(bedrijf)
      .where(eq(bedrijf.id, ctx.bedrijf.id));
    const [logo] = b?.logoBestandId
      ? await tx.select({ id: bestand.id, naam: bestand.naam, grootte: bestand.grootte, opgeladenOp: bestand.opgeladenOp })
        .from(bestand).where(and(eq(bestand.id, b.logoBestandId), eq(bestand.bedrijfId, ctx.bedrijf.id)))
      : [];
    return { kleur: b?.kleur ?? null, logo: logo ?? null };
  });
}

/* ------------------------------------------------------------------ */
/* Praktische noodgegevens                                             */
/* ------------------------------------------------------------------ */

export interface NoodInvoer { verzamelplaats?: string; ehbo?: string; nummers?: string }

function controleerNood(i: NoodInvoer) {
  return {
    noodVerzamelplaats: optioneleTekst(i.verzamelplaats, "Verzamelplaats", 1000),
    noodEhbo: optioneleTekst(i.ehbo, "EHBO", 1000),
    noodNummers: optioneleTekst(i.nummers, "Belangrijke nummers", 2000),
  };
}

/**
 * Noodgegevens bewaren: voor het hele bedrijf (eenheidId leeg) of voor één
 * vestiging. Vrije tekst, KIS legt geen inhoud op.
 */
export async function wijzigNoodgegevens(ctx: BedrijfsContext, eenheidId: string | null, invoer: NoodInvoer) {
  vereisWijzigen(ctx);
  const g = controleerNood(invoer);
  const id = (eenheidId ?? "").trim();
  await binnen(ctx, async (tx) => {
    if (!id) {
      await tx.update(bedrijf).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(bedrijf.id, ctx.bedrijf.id));
      return;
    }
    if (!UUID.test(id)) throw new KisFout("Onbekende vestiging.");
    const r = await tx.update(organisatieEenheid).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(organisatieEenheid.id, id), eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id),
        eq(organisatieEenheid.soort, "vestiging"), isNull(organisatieEenheid.opgehevenOp)))
      .returning({ id: organisatieEenheid.id });
    if (r.length === 0) throw new KisFout("Onbekende of opgeheven vestiging.");
  });
}

/* ------------------------------------------------------------------ */
/* Externe organisaties                                                */
/* ------------------------------------------------------------------ */

export interface ExterneOrganisatieInvoer {
  soort: string; naam: string; ondernemingsnummer?: string; adresStraat?: string; adresPostcode?: string; adresGemeente?: string;
  telefoon?: string; email?: string; website?: string; klantnummer?: string; opmerking?: string; van?: string;
}

function controleerOrganisatie(i: ExterneOrganisatieInvoer) {
  if (!EXTERNE_SOORTEN.some((s) => s.code === i.soort)) throw new KisFout("Kies een soort organisatie.");
  return {
    soort: i.soort,
    naam: verplichteTekst(i.naam, "Naam"),
    ondernemingsnummer: normaliseerOndernemingsnummer(i.ondernemingsnummer),
    adresStraat: optioneleTekst(i.adresStraat, "Straat en nummer"),
    adresPostcode: optioneleTekst(i.adresPostcode, "Postcode", 20),
    adresGemeente: optioneleTekst(i.adresGemeente, "Gemeente", 100),
    telefoon: optioneleTekst(i.telefoon, "Telefoon", 50),
    email: optioneleEmail(i.email),
    website: optioneleWebsite(i.website),
    klantnummer: optioneleTekst(i.klantnummer, "Aansluitings- of klantnummer", 100),
    opmerking: optioneleTekst(i.opmerking, "Opmerking", 2000),
  };
}

export async function maakExterneOrganisatie(ctx: BedrijfsContext, invoer: ExterneOrganisatieInvoer): Promise<string> {
  vereisWijzigen(ctx);
  const g = controleerOrganisatie(invoer);
  const van = controleerDatum(invoer.van, "Begindatum") ?? vandaag();
  return binnen(ctx, async (tx) => {
    const [r] = await tx.insert(externeOrganisatie).values({
      bedrijfId: ctx.bedrijf.id, ...g, van, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: externeOrganisatie.id });
    return r.id;
  });
}

/** Gegevens van een lopende organisatie wijzigen (geen begindatum, geen einddatum: daarvoor beëindigen). */
export async function wijzigExterneOrganisatie(ctx: BedrijfsContext, id: string, invoer: ExterneOrganisatieInvoer) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende externe organisatie.");
  const g = controleerOrganisatie(invoer);
  await binnen(ctx, async (tx) => {
    const r = await tx.update(externeOrganisatie).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(externeOrganisatie.id, id), eq(externeOrganisatie.bedrijfId, ctx.bedrijf.id), isNull(externeOrganisatie.tot)))
      .returning({ id: externeOrganisatie.id });
    if (r.length === 0) throw new KisFout("Onbekende of al beëindigde externe organisatie.");
  });
}

/**
 * Samenwerking beëindigen (bv. wissel van externe dienst). De lopende
 * contactpersonen worden op dezelfde datum beëindigd. Alles blijft in de historiek.
 */
export async function beeindigExterneOrganisatie(ctx: BedrijfsContext, id: string, tot?: string) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende externe organisatie.");
  const einde = controleerDatum(tot, "Einddatum") ?? vandaag();
  await binnen(ctx, async (tx) => {
    const r = await tx.update(externeOrganisatie).set({ tot: einde, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(externeOrganisatie.id, id), eq(externeOrganisatie.bedrijfId, ctx.bedrijf.id), isNull(externeOrganisatie.tot)))
      .returning({ id: externeOrganisatie.id, van: externeOrganisatie.van });
    if (r.length === 0) throw new KisFout("Onbekende of al beëindigde externe organisatie.");
    // Contacten die na de einddatum begonnen, krijgen hun eigen begindatum als einddatum (periode blijft geldig).
    await tx.update(externeContact)
      .set({ tot: sql`greatest(${einde}::date, ${externeContact.van})`, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(externeContact.organisatieId, id), eq(externeContact.bedrijfId, ctx.bedrijf.id), isNull(externeContact.tot)));
  });
}

export interface ExternContactInvoer {
  organisatieId: string; naam: string; rol: string; omschrijving?: string; telefoon?: string; email?: string; van?: string;
}

function controleerContact(i: Omit<ExternContactInvoer, "organisatieId">) {
  if (!EXTERNE_ROLLEN.some((r) => r.code === i.rol)) throw new KisFout("Kies een rol.");
  const omschrijving = optioneleTekst(i.omschrijving, "Omschrijving");
  if (i.rol === "andere" && !omschrijving) throw new KisFout("Omschrijf de rol.");
  return {
    naam: verplichteTekst(i.naam, "Naam"), rol: i.rol, omschrijving,
    telefoon: optioneleTekst(i.telefoon, "Telefoon", 50), email: optioneleEmail(i.email),
  };
}

export async function maakExternContact(ctx: BedrijfsContext, invoer: ExternContactInvoer): Promise<string> {
  vereisWijzigen(ctx);
  if (!UUID.test(invoer.organisatieId)) throw new KisFout("Onbekende externe organisatie.");
  const g = controleerContact(invoer);
  const van = controleerDatum(invoer.van, "Begindatum") ?? vandaag();
  return binnen(ctx, async (tx) => {
    const [r] = await tx.insert(externeContact).values({
      bedrijfId: ctx.bedrijf.id, organisatieId: invoer.organisatieId, ...g, van,
      aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: externeContact.id });
    return r.id;
  });
}

export async function wijzigExternContact(ctx: BedrijfsContext, id: string, invoer: Omit<ExternContactInvoer, "organisatieId">) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende contactpersoon.");
  const g = controleerContact(invoer);
  await binnen(ctx, async (tx) => {
    const r = await tx.update(externeContact).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(externeContact.id, id), eq(externeContact.bedrijfId, ctx.bedrijf.id), isNull(externeContact.tot)))
      .returning({ id: externeContact.id });
    if (r.length === 0) throw new KisFout("Onbekende of al beëindigde contactpersoon.");
  });
}

export async function beeindigExternContact(ctx: BedrijfsContext, id: string, tot?: string) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende contactpersoon.");
  const einde = controleerDatum(tot, "Einddatum") ?? vandaag();
  await binnen(ctx, async (tx) => {
    const r = await tx.update(externeContact).set({ tot: einde, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(externeContact.id, id), eq(externeContact.bedrijfId, ctx.bedrijf.id), isNull(externeContact.tot)))
      .returning({ id: externeContact.id });
    if (r.length === 0) throw new KisFout("Onbekende of al beëindigde contactpersoon.");
  });
}

/**
 * Externe organisaties met hun contactpersonen. Standaard enkel lopende
 * (zonder einddatum of met een einddatum vanaf vandaag); met historiek ook de beëindigde.
 */
export async function leesExterneOrganisaties(ctx: BedrijfsContext, opties: { metHistoriek?: boolean } = {}) {
  vereisLezen(ctx);
  return binnen(ctx, async (tx) => {
    const lopendOrg = or(isNull(externeOrganisatie.tot), gte(externeOrganisatie.tot, sql`kis_vandaag()`));
    const lopendContact = or(isNull(externeContact.tot), gte(externeContact.tot, sql`kis_vandaag()`));
    const organisaties = await tx.select().from(externeOrganisatie)
      .where(and(eq(externeOrganisatie.bedrijfId, ctx.bedrijf.id), opties.metHistoriek ? undefined : lopendOrg))
      .orderBy(asc(externeOrganisatie.soort), asc(externeOrganisatie.naam), desc(externeOrganisatie.van));
    const contacten = await tx.select().from(externeContact)
      .where(and(eq(externeContact.bedrijfId, ctx.bedrijf.id), opties.metHistoriek ? undefined : lopendContact))
      .orderBy(asc(externeContact.naam));
    return organisaties.map((o) => ({ ...o, contacten: contacten.filter((c) => c.organisatieId === o.id) }));
  });
}

/* ------------------------------------------------------------------ */
/* Beleidsverklaring                                                   */
/* ------------------------------------------------------------------ */

/**
 * De beleidsverklaring van het bedrijf: het (oudste niet-vervallen) document
 * van soort "Beleidsverklaring", met zijn versies volgens de rechten van de
 * bibliotheek. Null zonder leesrecht op de bibliotheek of als er nog geen is.
 */
export async function leesBeleidsverklaring(ctx: BedrijfsContext) {
  vereisLezen(ctx);
  if (!heeftRecht(ctx, "bibliotheek.lezen")) return null;
  const id = await zoekBeleidsverklaringId(ctx);
  return id ? haalDocument(ctx, id) : null;
}

async function zoekBeleidsverklaringId(ctx: BedrijfsContext): Promise<string | null> {
  return binnen(ctx, async (tx) => {
    const [d] = await tx.select({ id: document.id }).from(document)
      .where(and(eq(document.bedrijfId, ctx.bedrijf.id), eq(document.soort, SOORT_BELEIDSVERKLARING), isNull(document.vervallenOp),
        heeftRecht(ctx, "vertrouwelijk.lezen") ? undefined : eq(document.vertrouwelijk, false)))
      .orderBy(asc(document.aangemaaktOp)).limit(1);
    return d?.id ?? null;
  });
}

/**
 * Nieuwe (versie van de) beleidsverklaring: bestaat er nog geen, dan wordt
 * het document aangemaakt (soort Beleidsverklaring, ook getoond in het
 * bedrijfsprofiel); anders komt er een nieuwe versie bij hetzelfde document.
 * Oudere versies blijven raadpleegbaar.
 */
export async function nieuweBeleidsverklaring(ctx: BedrijfsContext, inhoud: NieuwBestand | null, opties: VersieOpties = {}) {
  vereisLezen(ctx);
  const id = await zoekBeleidsverklaringId(ctx);
  if (id) {
    await voegVersieToe(ctx, id, inhoud, opties);
    return { id };
  }
  return maakDocument(ctx, {
    titel: "Beleidsverklaring", soort: SOORT_BELEIDSVERKLARING, hoofdstuk: "bedrijfsprofiel", vertrouwelijk: false,
  }, inhoud, opties);
}

/**
 * Actieve personen om als ondertekenaar te kiezen (enkel naam). Voor wie
 * documenten beheert, ook zonder leesrecht op het bedrijfsprofiel.
 */
export async function ondertekenaars(ctx: BedrijfsContext): Promise<{ id: string; naam: string }[]> {
  if (!heeftRecht(ctx, "bibliotheek.beheren") && !heeftRecht(ctx, "bedrijfsprofiel.lezen")) return [];
  return binnen(ctx, async (tx) => {
    const rijen = await tx.select({ id: persoon.id, voornaam: persoon.voornaam, achternaam: persoon.achternaam }).from(persoon)
      .where(and(eq(persoon.bedrijfId, ctx.bedrijf.id), isNull(persoon.inactiefOp)))
      .orderBy(asc(persoon.achternaam), asc(persoon.voornaam));
    return rijen.map((r) => ({ id: r.id, naam: `${r.voornaam} ${r.achternaam}` }));
  });
}
