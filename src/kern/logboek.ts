/**
 * Logboek (stap 3): snelle invoer, lijst, detail, aanvullen en bijlagen.
 *
 * Regels:
 * - Enkel de titel is verplicht. Zonder titel wordt niets bewaard, ook geen
 *   bijlage (de titel wordt gecontroleerd vóór er iets wordt opgeslagen).
 * - Bij snelle invoer geen verantwoordelijke, deadline, prioriteit of bestemming.
 * - Bijlagen zijn gewone bestanden met een bestandsgebruik "logboekitem":
 *   één keer opgeslagen, niet gekopieerd.
 * - Zichtbaarheid (BESLIST door Rob, 2026-12-08): iedereen met toegang tot
 *   het bedrijf ziet alle logboekitems, behalve vertrouwelijke. Een
 *   vertrouwelijk item ziet enkel de auteur en wie "logboek.vertrouwelijk_lezen"
 *   heeft (preventiemedewerker, bedrijfsadmin, consultant).
 * - Aanvullen: wie "logboek.verwerken" heeft, altijd; de auteur zelf zolang het
 *   item de status Nieuw heeft.
 * - Er is geen verwijderfunctie. Verwijderen, statussen, archivering en
 *   koppelingen komen in stap 4.
 *
 * Elke functie controleert zelf de rechten; schermen roepen enkel deze functies aan.
 */
import { and, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { bestand, bestandGebruik, logboekitem, user } from "@/db/schema";
import { heeftRecht } from "./rechten";
import { metNieuweBestanden, registreerGebruikInTx, vertaalDatabankfout, type NieuwBestand } from "./bestanden";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";

/** Soort eigenaar in bestand_gebruik. */
export const EIGENAAR_LOGBOEK = "logboekitem";

export {
  CATEGORIEEN, MAX_BIJLAGEN, MAX_BIJLAGEN_SAMEN, MAX_TEKST, MAX_TITEL, STATUS_NAMEN,
  categorieNaam, controleerInvoer, logboekNummer, type LogboekInvoer,
} from "./logboek-regels";
import {
  MAX_BIJLAGEN, MAX_BIJLAGEN_SAMEN, STATUS_NAMEN, controleerInvoer, logboekNummer, type LogboekInvoer,
} from "./logboek-regels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function controleerBijlagen(bijlagen: NieuwBestand[]) {
  if (bijlagen.length > MAX_BIJLAGEN) throw new KisFout(`Maximaal ${MAX_BIJLAGEN} bijlagen per keer.`);
  const samen = bijlagen.reduce((s, b) => s + b.inhoud.byteLength, 0);
  if (samen > MAX_BIJLAGEN_SAMEN) {
    throw new KisFout(`De bijlagen zijn samen te groot (maximaal ${MAX_BIJLAGEN_SAMEN / 1024 / 1024} MB per keer).`);
  }
}

export function magVertrouwelijkZien(ctx: BedrijfsContext): boolean {
  return heeftRecht(ctx.rol, "logboek.vertrouwelijk_lezen");
}

function magAanvullen(ctx: BedrijfsContext, item: { aangemaaktDoor: string; status: string }): boolean {
  if (heeftRecht(ctx.rol, "logboek.verwerken")) return true;
  return heeftRecht(ctx.rol, "logboek.invoeren") && item.aangemaaktDoor === ctx.gebruiker.id && item.status === "nieuw";
}

/** Filter "mag dit item zien", bovenop de bedrijfsfilter. */
function zichtbaar(ctx: BedrijfsContext): SQL | undefined {
  return magVertrouwelijkZien(ctx)
    ? undefined
    : or(eq(logboekitem.vertrouwelijk, false), eq(logboekitem.aangemaaktDoor, ctx.gebruiker.id));
}

/* ------------------------------------------------------------------ */

/**
 * Snelle invoer. Titel verplicht, al de rest optioneel. Item en bijlagen
 * worden samen bewaard: lukt één bijlage niet, dan wordt niets bewaard.
 */
export async function maakLogboekitem(
  ctx: BedrijfsContext, invoer: LogboekInvoer, bijlagen: NieuwBestand[] = [],
): Promise<{ id: string; nummer: string }> {
  vereisRecht(ctx, "logboek.invoeren");
  const g = controleerInvoer(invoer); // eerst: zonder titel wordt ook geen bijlage opgeslagen
  controleerBijlagen(bijlagen);
  return metNieuweBestanden(ctx, bijlagen, async (tx, bestandIds) => {
    const [r] = await tx.insert(logboekitem).values({
      bedrijfId: ctx.bedrijf.id, titel: g.titel, tekst: g.tekst, categorie: g.categorie, vertrouwelijk: g.vertrouwelijk,
      // jaar en volgnummer zet de databank zelf (trigger); deze waarden worden overschreven.
      jaar: 0, volgnummer: 0,
      aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: logboekitem.id, jaar: logboekitem.jaar, volgnummer: logboekitem.volgnummer });
    for (const bestandId of bestandIds) await registreerGebruikInTx(tx, ctx, bestandId, EIGENAAR_LOGBOEK, r.id);
    return { id: r.id, nummer: logboekNummer(r) };
  }).catch(vertaalDatabankfout);
}

export interface LogboekFilter {
  /** Zoekt in titel en tekst, of op nummer (bv. LB-2026-0042 of 2026-42). */
  zoek?: string;
  categorie?: string;
  status?: string;
  /** Enkel items die ik zelf invoerde. */
  enkelEigen?: boolean;
  limiet?: number;
}

/** Escapet % en _ zodat zoektekst letterlijk gezocht wordt. */
function zoekPatroon(t: string) {
  return `%${t.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
}

/** Logboekitems die de gebruiker mag zien, nieuwste eerst. Altijd enkel het actieve bedrijf. */
export async function lijstLogboek(ctx: BedrijfsContext, filter: LogboekFilter = {}) {
  vereisRecht(ctx, "logboek.invoeren");
  const voorwaarden: (SQL | undefined)[] = [eq(logboekitem.bedrijfId, ctx.bedrijf.id), zichtbaar(ctx)];

  const zoek = (filter.zoek ?? "").trim().slice(0, 200);
  if (zoek) {
    const nr = /^(?:LB[-\s]?)?(\d{4})[-\s](\d{1,6})$/i.exec(zoek);
    voorwaarden.push(nr
      ? and(eq(logboekitem.jaar, Number(nr[1])), eq(logboekitem.volgnummer, Number(nr[2])))
      : or(ilike(logboekitem.titel, zoekPatroon(zoek)), ilike(logboekitem.tekst, zoekPatroon(zoek))));
  }
  if (filter.categorie) {
    voorwaarden.push(filter.categorie === "geen" ? isNull(logboekitem.categorie) : eq(logboekitem.categorie, filter.categorie));
  }
  if (filter.status && STATUS_NAMEN[filter.status]) voorwaarden.push(eq(logboekitem.status, filter.status));
  if (filter.enkelEigen) voorwaarden.push(eq(logboekitem.aangemaaktDoor, ctx.gebruiker.id));

  const limiet = Math.min(Math.max(filter.limiet ?? 200, 1), 500);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: logboekitem.id, jaar: logboekitem.jaar, volgnummer: logboekitem.volgnummer,
      titel: logboekitem.titel, categorie: logboekitem.categorie, status: logboekitem.status,
      vertrouwelijk: logboekitem.vertrouwelijk,
      aangemaaktOp: logboekitem.aangemaaktOp, aangemaaktDoor: logboekitem.aangemaaktDoor, auteur: user.name,
      bijlagen: sql<number>`(select count(*)::int from bestand_gebruik g
        where g.eigenaar_type = ${EIGENAAR_LOGBOEK} and g.eigenaar_id = ${logboekitem.id}::text
          and g.bedrijf_id = ${logboekitem.bedrijfId} and g.beeindigd_op is null)`,
    })
      .from(logboekitem)
      .innerJoin(user, eq(user.id, logboekitem.aangemaaktDoor))
      .where(and(...voorwaarden))
      .orderBy(desc(logboekitem.aangemaaktOp), desc(logboekitem.volgnummer))
      .limit(limiet));
}

async function leesItem(tx: Tx, ctx: BedrijfsContext, id: string, opties: { vergrendel?: boolean } = {}) {
  const q = tx.select().from(logboekitem)
    .where(and(eq(logboekitem.id, id), eq(logboekitem.bedrijfId, ctx.bedrijf.id), zichtbaar(ctx)));
  const [r] = await (opties.vergrendel ? q.for("update") : q);
  return r;
}

/**
 * Eén logboekitem met bijlagen, of null als het niet bestaat in het actieve
 * bedrijf of als de gebruiker het niet mag zien (we verklappen niet welk van beide).
 */
export async function haalLogboekitem(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "logboek.invoeren");
  if (!UUID.test(id)) return null;
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await leesItem(tx, ctx, id);
    if (!item) return null;
    const [auteur] = await tx.select({ naam: user.name }).from(user).where(eq(user.id, item.aangemaaktDoor));
    const [wijziger] = await tx.select({ naam: user.name }).from(user).where(eq(user.id, item.gewijzigdDoor));
    const bijlagen = await tx.select({
      gebruikId: bestandGebruik.id, bestandId: bestand.id, naam: bestand.naam, mimeType: bestand.mimeType,
      grootte: bestand.grootte, sinds: bestandGebruik.sinds,
    })
      .from(bestandGebruik)
      .innerJoin(bestand, and(eq(bestand.id, bestandGebruik.bestandId), eq(bestand.bedrijfId, bestandGebruik.bedrijfId)))
      .where(and(
        eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), eq(bestandGebruik.eigenaarType, EIGENAAR_LOGBOEK),
        eq(bestandGebruik.eigenaarId, item.id), isNull(bestandGebruik.beeindigdOp),
      ))
      .orderBy(bestandGebruik.sinds);
    return {
      ...item,
      nummer: logboekNummer(item),
      auteur: auteur?.naam ?? "",
      gewijzigdDoorNaam: wijziger?.naam ?? "",
      bijlagen,
      magAanvullen: magAanvullen(ctx, item),
    };
  });
}

/** Vergrendelt en controleert een item voor een wijziging. */
async function itemVoorWijziging(tx: Tx, ctx: BedrijfsContext, id: string) {
  const item = UUID.test(id) ? await leesItem(tx, ctx, id, { vergrendel: true }) : undefined;
  if (!item) throw new KisFout("Onbekend logboekitem.");
  if (!magAanvullen(ctx, item)) {
    throw new GeenToegang(item.aangemaaktDoor === ctx.gebruiker.id
      ? "Dit item wordt al verwerkt. Vraag een verwerker om het aan te vullen."
      : "Je mag dit logboekitem niet aanvullen.");
  }
  return item;
}

async function markeerActiviteit(tx: Tx, ctx: BedrijfsContext, id: string) {
  const nu = new Date();
  await tx.update(logboekitem)
    .set({ gewijzigdOp: nu, gewijzigdDoor: ctx.gebruiker.id, laatsteActiviteitOp: nu })
    .where(and(eq(logboekitem.id, id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
}

/** Titel, tekst en categorie aanvullen of corrigeren. Het technisch activiteitenlog bewaart oud en nieuw. */
export async function wijzigLogboekitem(ctx: BedrijfsContext, id: string, invoer: LogboekInvoer) {
  vereisRecht(ctx, "logboek.invoeren");
  const g = controleerInvoer(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await itemVoorWijziging(tx, ctx, id);
    if (item.titel === g.titel && item.tekst === g.tekst && item.categorie === g.categorie
      && item.vertrouwelijk === g.vertrouwelijk) return;
    const nu = new Date();
    await tx.update(logboekitem)
      .set({ ...g, gewijzigdOp: nu, gewijzigdDoor: ctx.gebruiker.id, laatsteActiviteitOp: nu })
      .where(and(eq(logboekitem.id, item.id), eq(logboekitem.bedrijfId, ctx.bedrijf.id)));
  });
}

/** Bijlagen toevoegen aan een bestaand item. */
export async function voegBijlagenToe(ctx: BedrijfsContext, id: string, bijlagen: NieuwBestand[]) {
  vereisRecht(ctx, "logboek.invoeren");
  if (bijlagen.length === 0) throw new KisFout("Kies minstens één bestand.");
  controleerBijlagen(bijlagen);
  // Eerst controleren (zonder iets op te slaan) dat de gebruiker het item mag aanvullen.
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) => itemVoorWijziging(tx, ctx, id));
  await metNieuweBestanden(ctx, bijlagen, async (tx, bestandIds) => {
    const item = await itemVoorWijziging(tx, ctx, id);
    for (const bestandId of bestandIds) await registreerGebruikInTx(tx, ctx, bestandId, EIGENAAR_LOGBOEK, item.id);
    await markeerActiviteit(tx, ctx, item.id);
  }).catch(vertaalDatabankfout);
}

/**
 * Een bijlage loskoppelen van het item. Het bestand zelf blijft bewaard
 * (en de historiek van het gebruik ook); het verschijnt niet meer bij het item.
 */
export async function verwijderBijlage(ctx: BedrijfsContext, id: string, gebruikId: string) {
  vereisRecht(ctx, "logboek.invoeren");
  if (!UUID.test(gebruikId)) throw new KisFout("Onbekende bijlage.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await itemVoorWijziging(tx, ctx, id);
    const r = await tx.update(bestandGebruik)
      .set({ beeindigdOp: new Date(), beeindigdDoor: ctx.gebruiker.id })
      .where(and(
        eq(bestandGebruik.id, gebruikId), eq(bestandGebruik.bedrijfId, ctx.bedrijf.id),
        eq(bestandGebruik.eigenaarType, EIGENAAR_LOGBOEK), eq(bestandGebruik.eigenaarId, item.id),
        isNull(bestandGebruik.beeindigdOp),
      ))
      .returning({ id: bestandGebruik.id });
    if (r.length === 0) throw new KisFout("Onbekende bijlage.");
    await markeerActiviteit(tx, ctx, item.id);
  });
}
