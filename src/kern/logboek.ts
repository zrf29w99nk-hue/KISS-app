/**
 * Logboek (stap 3): snelle invoer, lijst, detail, aanvullen en bijlagen.
 *
 * Regels:
 * - Enkel de titel is verplicht. Zonder titel wordt niets bewaard, ook geen
 *   bijlage (de titel wordt gecontroleerd vóór er iets wordt opgeslagen).
 * - Bij snelle invoer geen verantwoordelijke, deadline, prioriteit of bestemming.
 * - Bijlagen zijn gewone bestanden met een bestandsgebruik "logboekitem":
 *   één keer opgeslagen, niet gekopieerd.
 * - Zichtbaarheid (BESLIST door Rob, 2026-12-08 en 2026-12-14): wie de module
 *   logboek mag zien, ziet alle logboekitems, behalve vertrouwelijke. Een
 *   vertrouwelijk item ziet enkel de auteur en wie "vertrouwelijk.lezen"
 *   heeft (admin). Wie het logboek niet mag zien, kan wel snel invoeren en
 *   ziet dan enkel de eigen items.
 * - Aanvullen: wie "logboek.verwerken" heeft, altijd; de auteur zelf zolang het
 *   item de status Nieuw heeft.
 * - Stap 4 (verwerking, archief, verwijderen, historiek): zie logboek-verwerking.ts.
 *   Een gearchiveerd of verwijderd item kan niet aangevuld worden.
 * - Verwijderde items (enkel een markering) zijn onzichtbaar, behalve voor
 *   verwerkers die er uitdrukkelijk naar zoeken.
 *
 * Elke functie controleert zelf de rechten; schermen roepen enkel deze functies aan.
 */
import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { bestand, bestandGebruik, logboekitem, user } from "@/db/schema";
import { heeftRecht } from "./rechten";
import { metNieuweBestanden, registreerGebruikInTx, vertaalDatabankfout, type NieuwBestand } from "./bestanden";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";

export { UUID };

/** Soort eigenaar in bestand_gebruik. */
export const EIGENAAR_LOGBOEK = "logboekitem";

export {
  MAX_BIJLAGEN, MAX_BIJLAGEN_SAMEN, MAX_TEKST, MAX_TITEL, STATUS_NAMEN,
  categorieNaam, controleerInvoer, logboekNummer, type Categorie, type LogboekInvoer,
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
  return heeftRecht(ctx, "vertrouwelijk.lezen");
}

export function magVerwerken(ctx: BedrijfsContext): boolean {
  return heeftRecht(ctx, "logboek.verwerken");
}

interface ItemStaat { aangemaaktDoor: string; status: string; gearchiveerdOp: Date | null; verwijderdOp: Date | null }

export function magAanvullen(ctx: BedrijfsContext, item: ItemStaat): boolean {
  if (item.gearchiveerdOp || item.verwijderdOp) return false;
  if (heeftRecht(ctx, "logboek.verwerken")) return true;
  return heeftRecht(ctx, "logboek.invoeren") && item.aangemaaktDoor === ctx.gebruiker.id && item.status === "nieuw";
}

/**
 * VOORSTEL: de gewone verwijderfunctie. Een verwerker mag elk niet-gekoppeld
 * item verwijderen; de auteur het eigen item zolang het Nieuw en niet
 * gearchiveerd is. Gekoppelde items weigert de databank sowieso.
 */
export function magVerwijderen(ctx: BedrijfsContext, item: ItemStaat): boolean {
  if (item.verwijderdOp) return false;
  if (magVerwerken(ctx)) return true;
  return heeftRecht(ctx, "logboek.invoeren") && item.aangemaaktDoor === ctx.gebruiker.id
    && item.status === "nieuw" && !item.gearchiveerdOp;
}

/**
 * Filter "mag dit item zien", bovenop de bedrijfsfilter. Verwijderde items
 * zijn enkel zichtbaar voor verwerkers en enkel als daar om gevraagd wordt.
 */
export function zichtbaar(ctx: BedrijfsContext, opties: { metVerwijderd?: boolean } = {}): SQL | undefined {
  // Zonder "logboek.lezen" (module logboek niet zichtbaar): enkel de eigen items (snelle invoer).
  const vertrouwelijk = !heeftRecht(ctx, "logboek.lezen")
    ? eq(logboekitem.aangemaaktDoor, ctx.gebruiker.id)
    : magVertrouwelijkZien(ctx)
      ? undefined
      : or(eq(logboekitem.vertrouwelijk, false), eq(logboekitem.aangemaaktDoor, ctx.gebruiker.id));
  const verwijderd = opties.metVerwijderd && magVerwerken(ctx) ? undefined : isNull(logboekitem.verwijderdOp);
  return and(vertrouwelijk, verwijderd);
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
  /** Een status, of "te_verwerken" (Nieuw en In verwerking samen). */
  status?: string;
  /**
   * werklijst: zonder gearchiveerde items; archief: enkel gearchiveerde; alles.
   * Standaard de werklijst, behalve bij een zoekopdracht: gearchiveerde items blijven doorzoekbaar.
   */
  archief?: string;
  /** Enkel verwijderde items (enkel voor verwerkers). */
  verwijderd?: boolean;
  /** Enkel items die ik zelf invoerde. */
  enkelEigen?: boolean;
  limiet?: number;
}

/** Welke archiefweergave geldt voor deze filter (zie LogboekFilter.archief). */
export function archiefKeuze(filter: LogboekFilter): "werklijst" | "archief" | "alles" {
  if (filter.archief === "werklijst" || filter.archief === "archief" || filter.archief === "alles") return filter.archief;
  if (filter.verwijderd) return "alles";
  return (filter.zoek ?? "").trim() ? "alles" : "werklijst";
}

/** Escapet % en _ zodat zoektekst letterlijk gezocht wordt. */
function zoekPatroon(t: string) {
  return `%${t.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
}

/** Logboekitems die de gebruiker mag zien, nieuwste eerst. Altijd enkel het actieve bedrijf. */
export async function lijstLogboek(ctx: BedrijfsContext, filter: LogboekFilter = {}) {
  vereisRecht(ctx, "logboek.invoeren");
  const verwijderd = !!filter.verwijderd && magVerwerken(ctx);
  const voorwaarden: (SQL | undefined)[] = [
    eq(logboekitem.bedrijfId, ctx.bedrijf.id), zichtbaar(ctx, { metVerwijderd: verwijderd }),
    verwijderd ? isNotNull(logboekitem.verwijderdOp) : undefined,
  ];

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
  if (filter.status === "te_verwerken") voorwaarden.push(inArray(logboekitem.status, ["nieuw", "in_verwerking"]));
  else if (filter.status && STATUS_NAMEN[filter.status]) voorwaarden.push(eq(logboekitem.status, filter.status));
  const archief = archiefKeuze(filter);
  if (archief === "werklijst") voorwaarden.push(isNull(logboekitem.gearchiveerdOp));
  if (archief === "archief") voorwaarden.push(isNotNull(logboekitem.gearchiveerdOp));
  if (filter.enkelEigen) voorwaarden.push(eq(logboekitem.aangemaaktDoor, ctx.gebruiker.id));

  const limiet = Math.min(Math.max(filter.limiet ?? 200, 1), 500);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: logboekitem.id, jaar: logboekitem.jaar, volgnummer: logboekitem.volgnummer,
      titel: logboekitem.titel, categorie: logboekitem.categorie, status: logboekitem.status,
      vertrouwelijk: logboekitem.vertrouwelijk,
      gearchiveerdOp: logboekitem.gearchiveerdOp, verwijderdOp: logboekitem.verwijderdOp,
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

export async function leesItem(tx: Tx, ctx: BedrijfsContext, id: string, opties: { vergrendel?: boolean; metVerwijderd?: boolean } = {}) {
  if (!UUID.test(id)) return undefined;
  const q = tx.select().from(logboekitem)
    .where(and(eq(logboekitem.id, id), eq(logboekitem.bedrijfId, ctx.bedrijf.id), zichtbaar(ctx, { metVerwijderd: opties.metVerwijderd })));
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
    // Een verwerker kan een verwijderd item nog openen (om het ongedaan te maken).
    const item = await leesItem(tx, ctx, id, { metVerwijderd: true });
    if (!item) return null;
    const naamVan = async (uid: string | null) => {
      if (!uid) return "";
      const [r] = await tx.select({ naam: user.name }).from(user).where(eq(user.id, uid));
      return r?.naam ?? "";
    };
    const auteur = { naam: await naamVan(item.aangemaaktDoor) };
    const wijziger = { naam: await naamVan(item.gewijzigdDoor) };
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
      gearchiveerdDoorNaam: await naamVan(item.gearchiveerdDoor),
      verwijderdDoorNaam: await naamVan(item.verwijderdDoor),
      magAanvullen: magAanvullen(ctx, item),
      magVerwerken: magVerwerken(ctx),
      magVerwijderen: magVerwijderen(ctx, item),
    };
  });
}

/** Vergrendelt en controleert een item voor een wijziging. */
async function itemVoorWijziging(tx: Tx, ctx: BedrijfsContext, id: string) {
  const item = await leesItem(tx, ctx, id, { vergrendel: true });
  if (!item) throw new KisFout("Onbekend logboekitem.");
  if (item.gearchiveerdOp) throw new KisFout("Dit item is gearchiveerd. Herstel het eerst om het aan te vullen.");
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
  }).catch(vertaalDatabankfout);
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
