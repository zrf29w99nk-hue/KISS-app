/**
 * Logboek stap 4: verwerken, archiveren, herstellen, verwijderen, historiek,
 * koppelingen (voorbereiding) en de hoofdstukinstelling archieftermijn.
 *
 * Vastgelegd door Rob (productbriefing):
 * - Verwerkingsstatus (Nieuw, In verwerking, Verwerkt) en archief zijn twee
 *   aparte kenmerken. Een item kan gearchiveerd én onverwerkt zijn.
 * - "Verwerkt" = beoordeeld en vervolgstap bepaald, niet: actie uitgevoerd.
 * - Automatisch archiveren na één jaar inactiviteit (later instelbaar).
 *   Bekijken telt niet als activiteit; inhoudelijke wijziging, verwerking en
 *   nieuwe koppeling wel. Herstellen start een nieuwe activiteitsperiode.
 * - Gearchiveerde items: uit de werklijst, wel doorzoekbaar, status en
 *   koppelingen blijven, herstelbaar en opnieuw koppelbaar.
 * - Een gekoppeld item kan niet via de gewone verwijderfunctie verdwijnen.
 *   Definitieve verwijdering (bewaarbeheer) wordt NIET gebouwd.
 *
 * De databank bewaakt dezelfde regels (migratie 0008) en schrijft de historiek
 * zelf; deze functies controleren de rechten en geven duidelijke boodschappen.
 */
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { alsSysteemInBedrijf, metBedrijf, type Tx } from "@/db";
import { koppeling, logboekGebeurtenis, logboekInstelling, logboekitem, user } from "@/db/schema";
import { vertaalDatabankfout } from "./bestanden";
import { leesItem, magVerwerken, magVerwijderen, UUID } from "./logboek";
import { STATUS_NAMEN } from "./logboek-regels";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";

export const STANDAARD_ARCHIEFTERMIJN = 365;
export const MIN_ARCHIEFTERMIJN = 30;
export const MAX_ARCHIEFTERMIJN = 3650;
const MAX_TOELICHTING = 1000;

function schoneToelichting(t: string | null | undefined): string {
  const x = (t ?? "").replace(/\r\n/g, "\n").trim();
  if (x.length > MAX_TOELICHTING) throw new KisFout(`De toelichting is te lang (maximaal ${MAX_TOELICHTING} tekens).`);
  return x;
}

/** Geeft de toelichting mee aan de databanktrigger die de historiek schrijft (enkel binnen deze transactie). */
async function zetToelichting(tx: Tx, t: string) {
  await tx.execute(sql`select set_config('kis.toelichting', ${t}, true)`);
}

async function verwerkbaarItem(tx: Tx, ctx: BedrijfsContext, id: string) {
  const item = await leesItem(tx, ctx, id, { vergrendel: true });
  if (!item) throw new KisFout("Onbekend logboekitem.");
  return item;
}

/* ---------------- Verwerken ---------------- */

/**
 * Verwerkingsstatus wijzigen, met optionele toelichting (bv. de gekozen
 * vervolgstap). Elke overgang mag, ook terug (heropenen). Enkel voor verwerkers.
 */
export async function wijzigStatus(ctx: BedrijfsContext, id: string, status: string, toelichting?: string | null) {
  vereisRecht(ctx, "logboek.verwerken");
  if (!STATUS_NAMEN[status]) throw new KisFout("Onbekende status.");
  const t = schoneToelichting(toelichting);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await verwerkbaarItem(tx, ctx, id);
    if (item.verwijderdOp) throw new KisFout("Dit item is verwijderd.");
    if (item.gearchiveerdOp) throw new KisFout("Dit item is gearchiveerd. Herstel het eerst om de status te wijzigen.");
    if (item.status === status) throw new KisFout(`Dit item heeft al de status ${STATUS_NAMEN[status]}.`);
    await zetToelichting(tx, t);
    const nu = new Date();
    await tx.update(logboekitem)
      .set({ status, gewijzigdOp: nu, gewijzigdDoor: ctx.gebruiker.id, laatsteActiviteitOp: nu })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalDatabankfout);
}

/* ---------------- Archief ---------------- */

/** Handmatig archiveren. Status en koppelingen blijven ongewijzigd. Archiveren telt niet als activiteit. */
export async function archiveer(ctx: BedrijfsContext, id: string, toelichting?: string | null) {
  vereisRecht(ctx, "logboek.verwerken");
  const t = schoneToelichting(toelichting);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await verwerkbaarItem(tx, ctx, id);
    if (item.verwijderdOp) throw new KisFout("Dit item is verwijderd.");
    if (item.gearchiveerdOp) throw new KisFout("Dit item is al gearchiveerd.");
    await zetToelichting(tx, t);
    // Tijdstip en uitvoerder zet de databank.
    await tx.update(logboekitem).set({ gearchiveerdOp: new Date(), archiefAutomatisch: false })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalDatabankfout);
}

/** Herstellen uit het archief. Start een nieuwe activiteitsperiode (de databank zet de laatste activiteit op nu). */
export async function herstel(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "logboek.verwerken");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await verwerkbaarItem(tx, ctx, id);
    if (!item.gearchiveerdOp) throw new KisFout("Dit item is niet gearchiveerd.");
    await zetToelichting(tx, "");
    await tx.update(logboekitem).set({ gearchiveerdOp: null })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalDatabankfout);
}

/**
 * Automatische archivering voor het actieve bedrijf: items zonder activiteit
 * gedurende de ingestelde termijn. Uitgevoerd als "KIS" (geen persoon). Wordt
 * aangeroepen bij het openen van het logboek en van de jaarcijfers; later ook
 * dagelijks via `npm run kis:archiveer` op de server.
 * Geeft het aantal nieuw gearchiveerde items terug.
 */
export async function archiveerInactieveItems(ctx: BedrijfsContext): Promise<number> {
  vereisRecht(ctx, "logboek.invoeren");
  return alsSysteemInBedrijf(ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.execute<{ n: number }>(sql`select kis_logboek_archiveer(${ctx.bedrijf.id}::uuid) as n`);
    return Number(r?.n ?? 0);
  });
}

/* ---------------- Verwijderen ---------------- */

/** Actieve koppelingen van of naar dit item. */
async function actieveKoppelingen(tx: Tx, ctx: BedrijfsContext, id: string) {
  return tx.select().from(koppeling).where(and(
    eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp),
    or(and(eq(koppeling.bronType, "logboekitem"), eq(koppeling.bronId, id)),
      and(eq(koppeling.doelType, "logboekitem"), eq(koppeling.doelId, id))),
  )).orderBy(asc(koppeling.gekoppeldOp));
}

/**
 * Gewone verwijderfunctie: enkel een markering (nummer, historiek en bijlagen
 * blijven bewaard). Niet mogelijk voor een gekoppeld item.
 */
export async function verwijderLogboekitem(ctx: BedrijfsContext, id: string, reden?: string | null) {
  vereisRecht(ctx, "logboek.invoeren");
  const r = schoneToelichting(reden) || null;
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await verwerkbaarItem(tx, ctx, id);
    if (item.verwijderdOp) throw new KisFout("Dit item is al verwijderd.");
    if (!magVerwijderen(ctx, item)) {
      throw new GeenToegang(item.aangemaaktDoor === ctx.gebruiker.id
        ? "Dit item wordt al verwerkt of is gearchiveerd. Vraag een verwerker om het te verwijderen."
        : "Je mag dit logboekitem niet verwijderen.");
    }
    if ((await actieveKoppelingen(tx, ctx, item.id)).length > 0) {
      throw new KisFout("Dit logboekitem is gekoppeld aan een ander onderdeel en kan niet verwijderd worden. Archiveer het eventueel.");
    }
    await tx.update(logboekitem).set({ verwijderdOp: new Date(), verwijderReden: r })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalDatabankfout);
}

/** Verwijdering ongedaan maken (enkel verwerkers). Telt niet als activiteit. */
export async function maakVerwijderingOngedaan(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "logboek.verwerken");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await leesItem(tx, ctx, id, { vergrendel: true, metVerwijderd: true });
    if (!item) throw new KisFout("Onbekend logboekitem.");
    if (!item.verwijderdOp) throw new KisFout("Dit item is niet verwijderd.");
    await tx.update(logboekitem).set({ verwijderdOp: null })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalDatabankfout);
}

/* ---------------- Koppelingen (voorbereiding) ---------------- */

/**
 * Koppelt een logboekitem aan een onderdeel van een ander hoofdstuk. Nog geen
 * scherm: de doelhoofdstukken (meldingen, acties, agenda ...) volgen later en
 * roepen deze functie aan. Een nieuwe koppeling telt als activiteit en haalt
 * een gearchiveerd item terug uit het archief (de databank doet dat zelf).
 */
export async function koppelLogboekitem(ctx: BedrijfsContext, id: string, doel: { type: string; id: string }) {
  vereisRecht(ctx, "logboek.verwerken");
  if (!/^[a-z_]{2,40}$/.test(doel.type) || !doel.id || doel.id.length > 100) throw new KisFout("Ongeldig koppeldoel.");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await verwerkbaarItem(tx, ctx, id);
    if (item.verwijderdOp) throw new KisFout("Dit item is verwijderd.");
    const [k] = await tx.insert(koppeling).values({
      bedrijfId: ctx.bedrijf.id, bronType: "logboekitem", bronId: item.id, doelType: doel.type, doelId: doel.id,
      gekoppeldDoor: ctx.gebruiker.id,
    }).onConflictDoNothing().returning({ id: koppeling.id });
    if (!k) throw new KisFout("Deze koppeling bestaat al.");
    return k.id;
  }).catch(vertaalDatabankfout);
}

/** Koppeling beëindigen (markering; historiek blijft). Telt niet als activiteit. */
export async function ontkoppel(ctx: BedrijfsContext, koppelingId: string) {
  vereisRecht(ctx, "logboek.verwerken");
  if (!UUID.test(koppelingId)) throw new KisFout("Onbekende koppeling.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(koppeling).set({ ontkoppeldOp: new Date(), ontkoppeldDoor: ctx.gebruiker.id })
      .where(and(eq(koppeling.id, koppelingId), eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp)))
      .returning({ id: koppeling.id });
    if (r.length === 0) throw new KisFout("Onbekende koppeling.");
  });
}

/* ---------------- Historiek en koppelingen van één item ---------------- */

/**
 * Leesbare namen van koppeldoelen (hoofdstukken). Wordt aangevuld wanneer die
 * hoofdstukken gebouwd worden; een onbekend type wordt letterlijk getoond.
 */
export const KOPPELTYPE_NAMEN: Record<string, string> = {
  melding: "Meldingen",
  actie: "Acties (GPP/JAP)",
  agenda: "Preventieagenda",
  inspectie: "Werkplekinspecties",
  audit: "Interne audit",
  procedure: "Procedures",
  document: "Bibliotheek",
};

/** "Meldingen MEL-2026-0003", of het type zelf als het (nog) onbekend is. */
export function koppelOmschrijving(k: { type: string; id: string }): string {
  return `${KOPPELTYPE_NAMEN[k.type] ?? k.type} ${k.id}`.trim();
}

export const GEBEURTENIS_NAMEN: Record<string, string> = {
  aangemaakt: "Ingevoerd",
  aangevuld: "Aangevuld",
  bijlage_toegevoegd: "Bijlage toegevoegd",
  bijlage_losgekoppeld: "Bijlage losgekoppeld",
  status_gewijzigd: "Status gewijzigd",
  gearchiveerd: "Gearchiveerd",
  hersteld: "Hersteld uit archief",
  gekoppeld: "Gekoppeld",
  ontkoppeld: "Ontkoppeld",
  verwijderd: "Verwijderd",
  verwijdering_ongedaan: "Verwijdering ongedaan gemaakt",
};

/**
 * Inhoudelijke historiek en actieve koppelingen van een item, enkel als de
 * gebruiker het item mag zien (zelfde regels als de detailpagina).
 */
export async function historiekVan(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "logboek.invoeren");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await leesItem(tx, ctx, id, { metVerwijderd: true });
    if (!item) return null;
    const gebeurtenissen = await tx.select({
      id: logboekGebeurtenis.id, soort: logboekGebeurtenis.soort, tijdstip: logboekGebeurtenis.tijdstip,
      door: logboekGebeurtenis.door, doorNaam: user.name, statusVoor: logboekGebeurtenis.statusVoor,
      statusNa: logboekGebeurtenis.statusNa, toelichting: logboekGebeurtenis.toelichting, gegevens: logboekGebeurtenis.gegevens,
    })
      .from(logboekGebeurtenis)
      .leftJoin(user, eq(user.id, logboekGebeurtenis.door))
      .where(and(eq(logboekGebeurtenis.bedrijfId, ctx.bedrijf.id), eq(logboekGebeurtenis.logboekitemId, item.id)))
      .orderBy(asc(logboekGebeurtenis.tijdstip), asc(logboekGebeurtenis.id));
    const koppelingen = await actieveKoppelingen(tx, ctx, item.id);
    return { gebeurtenissen, koppelingen, magVerwerken: magVerwerken(ctx) };
  });
}

/* ---------------- Hoofdstukinstellingen ---------------- */

export async function logboekInstellingen(ctx: BedrijfsContext) {
  vereisRecht(ctx, "logboek.invoeren");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.select().from(logboekInstelling).where(eq(logboekInstelling.bedrijfId, ctx.bedrijf.id));
    return { archiefNaDagen: r?.archiefNaDagen ?? STANDAARD_ARCHIEFTERMIJN, gewijzigdOp: r?.gewijzigdOp ?? null };
  });
}

/**
 * Archieftermijn instellen (dagen zonder activiteit). Preventiemedewerker,
 * bedrijfsadmin of gemachtigde consultant (beslist door Rob, 2026-12-08). Een kortere termijn geldt meteen: items die al
 * langer inactief zijn, worden bij de volgende controle gearchiveerd.
 */
export async function wijzigArchieftermijn(ctx: BedrijfsContext, dagen: number) {
  vereisRecht(ctx, "logboek.instellingen");
  if (!Number.isInteger(dagen) || dagen < MIN_ARCHIEFTERMIJN || dagen > MAX_ARCHIEFTERMIJN) {
    throw new KisFout(`Kies een termijn tussen ${MIN_ARCHIEFTERMIJN} en ${MAX_ARCHIEFTERMIJN} dagen.`);
  }
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.insert(logboekInstelling)
      .values({ bedrijfId: ctx.bedrijf.id, archiefNaDagen: dagen, gewijzigdDoor: ctx.gebruiker.id })
      .onConflictDoUpdate({
        target: logboekInstelling.bedrijfId,
        set: { archiefNaDagen: dagen, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id },
      }));
}
