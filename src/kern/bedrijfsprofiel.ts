/**
 * Bedrijfsprofiel deel I (stap 5): identiteit, NACE-codes, vestigingen,
 * afdelingen, personen en roltoewijzingen.
 *
 * Regels:
 * - Bekijken: "bedrijfsprofiel.lezen" (iedereen met toegang, VOORSTEL).
 *   Wijzigen: "bedrijf.instellingen" (bedrijfsadmin, gemachtigde consultant).
 * - Een persoon wordt één keer ingevoerd. Rollen zijn aparte toewijzingen met
 *   een periode; één persoon kan meerdere rollen hebben, eventueel per
 *   vestiging of afdeling. Overzichten tonen dezelfde toewijzingen, ze
 *   kopiëren niets.
 * - Niets wordt verwijderd: NACE-codes worden beëindigd, eenheden opgeheven,
 *   personen op "niet meer actief" gezet, rollen krijgen een einddatum. Het
 *   technisch activiteitenlog bewaart elke wijziging (oud en nieuw).
 * - Actuele gegevens: het profiel is altijd actueel. Afgesloten documenten en
 *   rapporten (vanaf stap 6) leggen bij afsluiting een eigen momentopname vast.
 *
 * Elke functie controleert zelf de rechten; schermen roepen enkel deze functies aan.
 */
import { and, asc, eq, gte, isNotNull, isNull, or, sql } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { bedrijf, bedrijfNace, organisatieEenheid, persoon, roltoewijzing, toegang, user } from "@/db/schema";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import {
  controleerDatum, EENHEID_SOORTEN, isActieveToewijzing, normaliseerNace, normaliseerOndernemingsnummer,
  optioneleEmail, optioneleTekst, optioneleWebsite, PERSOON_ROLLEN, vandaag, verplichteTekst, vindPersoonRol,
  isToekenbareRol, type EenheidSoort,
  controleerKenmerken,
} from "./profiel-regels";
import { heeftRecht } from "./rechten";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function magProfielWijzigen(ctx: BedrijfsContext): boolean {
  return heeftRecht(ctx, "bedrijfsprofiel.wijzigen");
}

export function vereisLezen(ctx: BedrijfsContext) { vereisRecht(ctx, "bedrijfsprofiel.lezen"); }
export function vereisWijzigen(ctx: BedrijfsContext) {
  if (!magProfielWijzigen(ctx)) throw new GeenToegang("Je mag het bedrijfsprofiel niet wijzigen.");
}

/** Zet databankmeldingen om naar een begrijpelijke boodschap. */
export function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  const regels: [string, string][] = [
    ["KIS_EENHEID_KRING", "Een afdeling kan niet onder zichzelf of onder een eigen onderafdeling hangen."],
    ["KIS_EENHEID_OPGEHEVEN", "Deze vestiging of afdeling (of de bovenliggende) is opgeheven."],
    ["KIS_PERSOON_ACCOUNT", "Dit account heeft geen toegang tot dit bedrijf."],
    ["KIS_PERSOON_ROLLEN", "Deze persoon heeft nog lopende rollen. Beëindig die eerst."],
    ["KIS_ROL_VERVALLEN", "Deze rol is opgesplitst. Kies brandbestrijding, evacuatie of coördinator noodplan."],
    ["KIS_PERSOON_INACTIEF", "Deze persoon is niet meer actief."],
    ["KIS_LEIDINGGEVENDE_INACTIEF", "De gekozen leidinggevende is niet meer actief."],
    ["KIS_RAPPORTERING_KRING", "Iemand kan niet (onrechtstreeks) aan zichzelf rapporteren."],
    ["KIS_RAPPORTERING_IN_GEBRUIK", "Er rapporteren nog personen aan deze persoon. Wijs hen eerst een andere leidinggevende toe."],
    ["persoon_rapporteert_aan_fk", "De gekozen leidinggevende hoort niet bij dit bedrijf."],
    ["organisatie_eenheid_naam_uniek", "Er bestaat al een actieve vestiging of afdeling met deze naam op deze plaats."],
    ["bedrijf_nace_een_actief", "Deze NACE-code staat al in het profiel."],
    ["persoon_een_account", "Dit account is al aan een andere persoon gekoppeld."],
    ["roltoewijzing_geen_dubbel", "Deze persoon heeft deze rol al (zonder einddatum)."],
    ["roltoewijzing_periode", "De einddatum ligt vóór de begindatum."],
  ];
  for (const [code, boodschap] of regels) if (t.includes(code)) throw new KisFout(boodschap);
  const eenheidInGebruik = /KIS_EENHEID_IN_GEBRUIK: ([^\n]*)/.exec(t);
  if (eenheidInGebruik) throw new KisFout(eenheidInGebruik[1].charAt(0).toUpperCase() + eenheidInGebruik[1].slice(1));
  throw e;
}

export function binnen<T>(ctx: BedrijfsContext, werk: (tx: Tx) => Promise<T>): Promise<T> {
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, werk).catch(vertaal);
}

/* ------------------------------------------------------------------ */
/* Identiteit                                                          */
/* ------------------------------------------------------------------ */

export interface IdentiteitInvoer {
  naam: string; vennootschapsvorm?: string; ondernemingsnummer?: string; activiteiten?: string;
  adresStraat?: string; adresPostcode?: string; adresGemeente?: string; adresLand?: string;
  telefoon?: string; email?: string; website?: string;
}

export function controleerIdentiteit(i: IdentiteitInvoer) {
  return {
    naam: verplichteTekst(i.naam, "Bedrijfsnaam"),
    vennootschapsvorm: optioneleTekst(i.vennootschapsvorm, "Vennootschapsvorm", 100),
    ondernemingsnummer: normaliseerOndernemingsnummer(i.ondernemingsnummer),
    activiteiten: optioneleTekst(i.activiteiten, "Activiteiten", 4000),
    adresStraat: optioneleTekst(i.adresStraat, "Straat en nummer"),
    adresPostcode: optioneleTekst(i.adresPostcode, "Postcode", 20),
    adresGemeente: optioneleTekst(i.adresGemeente, "Gemeente", 100),
    adresLand: optioneleTekst(i.adresLand, "Land", 100),
    telefoon: optioneleTekst(i.telefoon, "Telefoon", 50),
    email: optioneleEmail(i.email),
    website: optioneleWebsite(i.website),
  };
}

export async function wijzigIdentiteit(ctx: BedrijfsContext, invoer: IdentiteitInvoer) {
  vereisWijzigen(ctx);
  const g = controleerIdentiteit(invoer);
  await binnen(ctx, (tx) =>
    tx.update(bedrijf).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(bedrijf.id, ctx.bedrijf.id)));
}

/**
 * Kenmerken voor de beschrijving van de organisatie in GPP/JAP (BESLIST Rob,
 * 16/12/2026): aantal werknemers, categorie en opleidingsniveau IPA.
 */
export async function wijzigKenmerken(ctx: BedrijfsContext, invoer: Parameters<typeof controleerKenmerken>[0]) {
  vereisWijzigen(ctx);
  const g = controleerKenmerken(invoer);
  await binnen(ctx, (tx) =>
    tx.update(bedrijf).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(bedrijf.id, ctx.bedrijf.id)));
}

/* ------------------------------------------------------------------ */
/* NACE-codes                                                          */
/* ------------------------------------------------------------------ */

export async function voegNaceToe(ctx: BedrijfsContext, invoer: { code: string; omschrijving?: string; hoofdactiviteit?: boolean }) {
  vereisWijzigen(ctx);
  const code = normaliseerNace(invoer.code);
  const omschrijving = optioneleTekst(invoer.omschrijving, "Omschrijving", 300);
  await binnen(ctx, async (tx) => {
    if (invoer.hoofdactiviteit) await wisHoofdactiviteit(tx, ctx);
    await tx.insert(bedrijfNace).values({
      bedrijfId: ctx.bedrijf.id, code, omschrijving, hoofdactiviteit: !!invoer.hoofdactiviteit, toegevoegdDoor: ctx.gebruiker.id,
    });
  });
}

async function wisHoofdactiviteit(tx: Tx, ctx: BedrijfsContext) {
  await tx.update(bedrijfNace).set({ hoofdactiviteit: false })
    .where(and(eq(bedrijfNace.bedrijfId, ctx.bedrijf.id), isNull(bedrijfNace.beeindigdOp), eq(bedrijfNace.hoofdactiviteit, true)));
}

export async function maakHoofdactiviteit(ctx: BedrijfsContext, id: string) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende NACE-code.");
  await binnen(ctx, async (tx) => {
    await wisHoofdactiviteit(tx, ctx);
    const r = await tx.update(bedrijfNace).set({ hoofdactiviteit: true })
      .where(and(eq(bedrijfNace.id, id), eq(bedrijfNace.bedrijfId, ctx.bedrijf.id), isNull(bedrijfNace.beeindigdOp)))
      .returning({ id: bedrijfNace.id });
    if (r.length === 0) throw new KisFout("Onbekende NACE-code.");
  });
}

export async function beeindigNace(ctx: BedrijfsContext, id: string) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende NACE-code.");
  await binnen(ctx, async (tx) => {
    const r = await tx.update(bedrijfNace).set({ beeindigdOp: new Date(), beeindigdDoor: ctx.gebruiker.id, hoofdactiviteit: false })
      .where(and(eq(bedrijfNace.id, id), eq(bedrijfNace.bedrijfId, ctx.bedrijf.id), isNull(bedrijfNace.beeindigdOp)))
      .returning({ id: bedrijfNace.id });
    if (r.length === 0) throw new KisFout("Onbekende NACE-code.");
  });
}

/* ------------------------------------------------------------------ */
/* Vestigingen en afdelingen                                           */
/* ------------------------------------------------------------------ */

export interface EenheidInvoer {
  soort?: string; naam: string; bovenliggendeId?: string;
  adresStraat?: string; adresPostcode?: string; adresGemeente?: string; opmerking?: string;
}

function controleerEenheid(i: EenheidInvoer) {
  const boven = (i.bovenliggendeId ?? "").trim() || null;
  if (boven && !UUID.test(boven)) throw new KisFout("Onbekende bovenliggende eenheid.");
  return {
    naam: verplichteTekst(i.naam, "Naam"),
    bovenliggendeId: boven,
    adresStraat: optioneleTekst(i.adresStraat, "Straat en nummer"),
    adresPostcode: optioneleTekst(i.adresPostcode, "Postcode", 20),
    adresGemeente: optioneleTekst(i.adresGemeente, "Gemeente", 100),
    opmerking: optioneleTekst(i.opmerking, "Opmerking", 2000),
  };
}

export async function maakEenheid(ctx: BedrijfsContext, invoer: EenheidInvoer): Promise<string> {
  vereisWijzigen(ctx);
  const soort = invoer.soort as EenheidSoort;
  if (!EENHEID_SOORTEN.includes(soort)) throw new KisFout("Kies vestiging of afdeling.");
  const g = controleerEenheid(invoer);
  if (soort === "vestiging" && g.bovenliggendeId) throw new KisFout("Een vestiging hangt niet onder een andere eenheid.");
  return binnen(ctx, async (tx) => {
    const [r] = await tx.insert(organisatieEenheid).values({
      bedrijfId: ctx.bedrijf.id, soort, ...g, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: organisatieEenheid.id });
    return r.id;
  });
}

export async function wijzigEenheid(ctx: BedrijfsContext, id: string, invoer: EenheidInvoer) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende eenheid.");
  const g = controleerEenheid(invoer);
  await binnen(ctx, async (tx) => {
    const [e] = await tx.select().from(organisatieEenheid)
      .where(and(eq(organisatieEenheid.id, id), eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id))).for("update");
    if (!e) throw new KisFout("Onbekende eenheid.");
    if (e.opgehevenOp) throw new KisFout("Deze eenheid is opgeheven. Heropen ze eerst.");
    if (e.soort === "vestiging" && g.bovenliggendeId) throw new KisFout("Een vestiging hangt niet onder een andere eenheid.");
    await tx.update(organisatieEenheid).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(organisatieEenheid.id, id), eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id)));
  });
}

export async function hefEenheidOp(ctx: BedrijfsContext, id: string, opheffen = true) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende eenheid.");
  await binnen(ctx, async (tx) => {
    const r = await tx.update(organisatieEenheid)
      .set(opheffen
        ? { opgehevenOp: new Date(), opgehevenDoor: ctx.gebruiker.id }
        : { opgehevenOp: null, opgehevenDoor: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(organisatieEenheid.id, id), eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id),
        opheffen ? isNull(organisatieEenheid.opgehevenOp) : isNotNull(organisatieEenheid.opgehevenOp)))
      .returning({ id: organisatieEenheid.id });
    if (r.length === 0) throw new KisFout(opheffen ? "Onbekende of al opgeheven eenheid." : "Onbekende of niet opgeheven eenheid.");
  });
}

/* ------------------------------------------------------------------ */
/* Personen                                                            */
/* ------------------------------------------------------------------ */

export interface PersoonInvoer {
  voornaam: string; achternaam: string; functie?: string; email?: string; telefoon?: string; gebruikerId?: string;
  /** Rechtstreekse leidinggevende (persoon-id), basis voor het organigram. */
  rapporteertAanId?: string;
}

function controleerPersoon(i: PersoonInvoer) {
  return {
    voornaam: verplichteTekst(i.voornaam, "Voornaam", 100),
    achternaam: verplichteTekst(i.achternaam, "Achternaam", 100),
    functie: optioneleTekst(i.functie, "Functie"),
    email: optioneleEmail(i.email),
    telefoon: optioneleTekst(i.telefoon, "Telefoon", 50),
    gebruikerId: (i.gebruikerId ?? "").trim() || null,
    rapporteertAanId: controleerLeidinggevende(i.rapporteertAanId),
  };
}

function controleerLeidinggevende(id: string | undefined): string | null {
  const t = (id ?? "").trim();
  if (!t) return null;
  if (!UUID.test(t)) throw new KisFout("Kies een geldige leidinggevende.");
  return t;
}

export async function maakPersoon(ctx: BedrijfsContext, invoer: PersoonInvoer): Promise<string> {
  vereisWijzigen(ctx);
  const g = controleerPersoon(invoer);
  return binnen(ctx, async (tx) => {
    const [r] = await tx.insert(persoon).values({
      bedrijfId: ctx.bedrijf.id, ...g, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: persoon.id });
    return r.id;
  });
}

export async function wijzigPersoon(ctx: BedrijfsContext, id: string, invoer: PersoonInvoer) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende persoon.");
  const g = controleerPersoon(invoer);
  await binnen(ctx, async (tx) => {
    const r = await tx.update(persoon).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(persoon.id, id), eq(persoon.bedrijfId, ctx.bedrijf.id), isNull(persoon.inactiefOp)))
      .returning({ id: persoon.id });
    if (r.length === 0) throw new KisFout("Onbekende of niet meer actieve persoon.");
  });
}

/** Niet meer actief (bv. uit dienst) of opnieuw actief. Lopende rollen moeten eerst beëindigd zijn. */
export async function zetPersoonActief(ctx: BedrijfsContext, id: string, actief: boolean) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende persoon.");
  await binnen(ctx, async (tx) => {
    const r = await tx.update(persoon)
      .set(actief
        ? { inactiefOp: null, inactiefDoor: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }
        : { inactiefOp: new Date(), inactiefDoor: ctx.gebruiker.id })
      .where(and(eq(persoon.id, id), eq(persoon.bedrijfId, ctx.bedrijf.id),
        actief ? isNotNull(persoon.inactiefOp) : isNull(persoon.inactiefOp)))
      .returning({ id: persoon.id });
    if (r.length === 0) throw new KisFout(actief ? "Onbekende persoon of al actief." : "Onbekende persoon of al niet meer actief.");
  });
}

/** Accounts met actieve toegang tot dit bedrijf, om aan een persoon te koppelen. */
export async function koppelbareAccounts(ctx: BedrijfsContext) {
  vereisWijzigen(ctx);
  return binnen(ctx, (tx) =>
    tx.select({ id: user.id, naam: user.name, email: user.email })
      .from(toegang).innerJoin(user, eq(user.id, toegang.gebruikerId))
      .where(and(eq(toegang.bedrijfId, ctx.bedrijf.id), isNull(toegang.ingetrokkenOp)))
      .orderBy(asc(user.name)));
}

/* ------------------------------------------------------------------ */
/* Roltoewijzingen                                                     */
/* ------------------------------------------------------------------ */

export interface RolInvoer { persoonId: string; rol: string; omschrijving?: string; eenheidId?: string; van?: string }

export async function kenRolToe(ctx: BedrijfsContext, invoer: RolInvoer): Promise<string> {
  vereisWijzigen(ctx);
  if (!UUID.test(invoer.persoonId)) throw new KisFout("Onbekende persoon.");
  if (!vindPersoonRol(invoer.rol)) throw new KisFout("Kies een rol.");
  if (!isToekenbareRol(invoer.rol)) throw new KisFout("Deze rol is opgesplitst. Kies brandbestrijding, evacuatie of coördinator noodplan.");
  const omschrijving = optioneleTekst(invoer.omschrijving, "Omschrijving");
  if (invoer.rol === "andere" && !omschrijving) throw new KisFout("Omschrijf de rol.");
  const eenheidId = (invoer.eenheidId ?? "").trim() || null;
  if (eenheidId && !UUID.test(eenheidId)) throw new KisFout("Onbekende vestiging of afdeling.");
  const van = controleerDatum(invoer.van, "Begindatum") ?? vandaag();
  return binnen(ctx, async (tx) => {
    const [r] = await tx.insert(roltoewijzing).values({
      bedrijfId: ctx.bedrijf.id, persoonId: invoer.persoonId, rol: invoer.rol, omschrijving, eenheidId, van,
      aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: roltoewijzing.id });
    return r.id;
  });
}

/** Rol beëindigen: einddatum invullen (standaard vandaag). De toewijzing blijft in de historiek. */
export async function beeindigRol(ctx: BedrijfsContext, id: string, tot?: string) {
  vereisWijzigen(ctx);
  if (!UUID.test(id)) throw new KisFout("Onbekende rol.");
  const einde = controleerDatum(tot, "Einddatum") ?? vandaag();
  await binnen(ctx, async (tx) => {
    const r = await tx.update(roltoewijzing).set({ tot: einde, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(roltoewijzing.id, id), eq(roltoewijzing.bedrijfId, ctx.bedrijf.id), isNull(roltoewijzing.tot)))
      .returning({ id: roltoewijzing.id });
    if (r.length === 0) throw new KisFout("Onbekende of al beëindigde rol.");
  });
}

/* ------------------------------------------------------------------ */
/* Lezen                                                               */
/* ------------------------------------------------------------------ */

export interface Toewijzing {
  id: string; persoonId: string; rol: string; omschrijving: string | null; eenheidId: string | null;
  van: string; tot: string | null; persoonNaam: string; persoonActief: boolean;
}

async function leesToewijzingen(tx: Tx, ctx: BedrijfsContext, opties: { persoonId?: string; enkelLopend?: boolean }) {
  const rijen = await tx.select({
    id: roltoewijzing.id, persoonId: roltoewijzing.persoonId, rol: roltoewijzing.rol, omschrijving: roltoewijzing.omschrijving,
    eenheidId: roltoewijzing.eenheidId, van: roltoewijzing.van, tot: roltoewijzing.tot,
    voornaam: persoon.voornaam, achternaam: persoon.achternaam, inactiefOp: persoon.inactiefOp,
  })
    .from(roltoewijzing)
    .innerJoin(persoon, and(eq(persoon.id, roltoewijzing.persoonId), eq(persoon.bedrijfId, roltoewijzing.bedrijfId)))
    .where(and(
      eq(roltoewijzing.bedrijfId, ctx.bedrijf.id),
      opties.persoonId ? eq(roltoewijzing.persoonId, opties.persoonId) : undefined,
      opties.enkelLopend ? or(isNull(roltoewijzing.tot), gte(roltoewijzing.tot, sql`kis_vandaag()`)) : undefined,
    ))
    .orderBy(asc(persoon.achternaam), asc(persoon.voornaam), asc(roltoewijzing.van));
  return rijen.map((r): Toewijzing => ({
    id: r.id, persoonId: r.persoonId, rol: r.rol, omschrijving: r.omschrijving, eenheidId: r.eenheidId, van: r.van, tot: r.tot,
    persoonNaam: `${r.voornaam} ${r.achternaam}`, persoonActief: !r.inactiefOp,
  }));
}

/** Het volledige profiel voor het overzicht. Enkel actieve NACE-codes; eenheden en personen met hun status. */
export async function leesProfiel(ctx: BedrijfsContext) {
  vereisLezen(ctx);
  return binnen(ctx, async (tx) => {
    const [b] = await tx.select().from(bedrijf).where(eq(bedrijf.id, ctx.bedrijf.id));
    const nace = await tx.select().from(bedrijfNace)
      .where(and(eq(bedrijfNace.bedrijfId, ctx.bedrijf.id), isNull(bedrijfNace.beeindigdOp)))
      .orderBy(sql`${bedrijfNace.hoofdactiviteit} desc`, asc(bedrijfNace.code));
    const eenheden = await tx.select().from(organisatieEenheid)
      .where(eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(organisatieEenheid.naam));
    const personen = await tx.select().from(persoon)
      .where(eq(persoon.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(persoon.achternaam), asc(persoon.voornaam));
    const toewijzingen = (await leesToewijzingen(tx, ctx, { enkelLopend: true })).filter((t) => isActieveToewijzing(t));
    return { bedrijf: b, nace, eenheden, personen, toewijzingen };
  });
}

/** Eén persoon met al zijn of haar toewijzingen (ook beëindigde en toekomstige). */
export async function haalPersoon(ctx: BedrijfsContext, id: string) {
  vereisLezen(ctx);
  if (!UUID.test(id)) return null;
  return binnen(ctx, async (tx) => {
    const [p] = await tx.select().from(persoon).where(and(eq(persoon.id, id), eq(persoon.bedrijfId, ctx.bedrijf.id)));
    if (!p) return null;
    const [account] = p.gebruikerId
      ? await tx.select({ naam: user.name, email: user.email }).from(user).where(eq(user.id, p.gebruikerId))
      : [];
    const toewijzingen = await leesToewijzingen(tx, ctx, { persoonId: id });
    return { ...p, account: account ?? null, toewijzingen };
  });
}

/**
 * Boom van eenheden: vestigingen bovenaan, afdelingen eronder (ook
 * afdelingen zonder vestiging bovenaan). Zonder databank, voor het scherm.
 */
export function eenheidBoom<T extends { id: string; bovenliggendeId: string | null; soort: string; naam: string }>(eenheden: T[]) {
  const kinderen = new Map<string | null, T[]>();
  for (const e of eenheden) {
    const k = e.bovenliggendeId && eenheden.some((x) => x.id === e.bovenliggendeId) ? e.bovenliggendeId : null;
    kinderen.set(k, [...(kinderen.get(k) ?? []), e]);
  }
  const uit: { eenheid: T; diepte: number }[] = [];
  const bezocht = new Set<string>();
  const loop = (ouder: string | null, diepte: number) => {
    const lijst = (kinderen.get(ouder) ?? []).sort((a, b) =>
      a.soort === b.soort ? a.naam.localeCompare(b.naam, "nl") : a.soort === "vestiging" ? -1 : 1);
    for (const e of lijst) {
      if (bezocht.has(e.id)) continue;
      bezocht.add(e.id);
      uit.push({ eenheid: e, diepte });
      loop(e.id, diepte + 1);
    }
  };
  loop(null, 0);
  return uit;
}

/** Volledige naam van een eenheid met haar bovenliggende eenheden, bv. "Genk › Werkplaats". */
export function eenheidPad(id: string | null, eenheden: { id: string; naam: string; bovenliggendeId: string | null }[]): string {
  const delen: string[] = [];
  let huidige = eenheden.find((e) => e.id === id);
  for (let i = 0; huidige && i < 20; i++) {
    delen.unshift(huidige.naam);
    huidige = eenheden.find((e) => e.id === huidige!.bovenliggendeId);
  }
  return delen.join(" › ");
}

export { PERSOON_ROLLEN };
