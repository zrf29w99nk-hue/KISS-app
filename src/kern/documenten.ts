/**
 * Documenten en bibliotheek (stap 6, basis).
 *
 * Regels:
 * - Een document heeft een vast nummer (DOC-jaar-volgnr) en één of meer
 *   versies. Elke versie is één bestand, één keer opgeslagen (geen kopie).
 * - Een nieuwe versie begint als concept. Een concept wordt definitief of
 *   geschrapt. Definitieve versies veranderen nooit meer; de hoogste
 *   definitieve is de geldende, oudere blijven raadpleegbaar ("vervangen").
 *   De databank bewaakt dit ook (migratie 0013).
 * - De bibliotheek is een overzicht, geen aparte opslag. Een hoofdstuk dat
 *   een document toont (nu: bedrijfsprofiel voor basisdocumenten) leest
 *   hetzelfde document met dezelfde versies.
 * - Zichtbaarheid: iedereen met "bibliotheek.lezen" ziet de geldende versie
 *   van niet-vertrouwelijke, niet-vervallen documenten (BESLIST door Rob,
 *   2026-12-14: enkel de geldende, geen vervangen versies).
 *   Wie "bibliotheek.beheren" heeft, ziet ook concepten, geschrapte versies
 *   en vervallen documenten. Vertrouwelijke documenten ziet en maakt enkel
 *   wie "vertrouwelijk.lezen" heeft (admin, BESLIST door Rob 2026-12-14).
 *
 * Elke functie controleert zelf de rechten; schermen roepen enkel deze functies aan.
 */
import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { document, documentVersie, bestand, user } from "@/db/schema";
import { heeftRecht } from "./rechten";
import { metNieuweBestanden, registreerGebruikInTx, vertaalDatabankfout, type NieuwBestand } from "./bestanden";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import {
  controleerDocument, controleerVersielabel, controleerVervalReden, controleerWijziging, documentNummer, documentStatus,
  SOORT_SJABLOON, type DocumentInvoer, type DocumentStatus,
} from "./document-regels";
import { controleerDatum, vandaag } from "./profiel-regels";

/** Soort eigenaar in bestand_gebruik. */
export const EIGENAAR_VERSIE = "document_versie";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function magBibliotheekBeheren(ctx: BedrijfsContext): boolean {
  return heeftRecht(ctx, "bibliotheek.beheren");
}

/** Vertrouwelijk markeren kan enkel wie vertrouwelijke documenten ook mag zien. */
function vereisVertrouwelijkRecht(ctx: BedrijfsContext, vertrouwelijk: boolean) {
  if (vertrouwelijk && !heeftRecht(ctx, "vertrouwelijk.lezen")) {
    throw new KisFout("Enkel een admin kan een document vertrouwelijk maken.");
  }
}

/** Vertaalt databankweigeringen van dit hoofdstuk naar een begrijpelijke boodschap. */
function vertaalDocumentfout(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (t.includes("KIS_DOCUMENT_VERVALLEN")) throw new KisFout("Dit document is vervallen. Neem het eerst opnieuw in gebruik.");
  if (t.includes("KIS_DOCUMENT_CONCEPT")) throw new KisFout("Er is nog een conceptversie. Maak die definitief of schrap ze eerst.");
  if (t.includes("KIS_VERSIE_VASTGESTELD")) throw new KisFout("Een definitieve of geschrapte versie kan niet meer gewijzigd worden. Laad een nieuwe versie op.");
  if (t.includes("KIS_SOORT_ONGELDIG")) throw new KisFout("Deze soort bestaat niet (meer) of is uitgeschakeld. Kies een andere soort.");
  if (t.includes("document_versie_ondertekend_fk")) throw new KisFout("De gekozen persoon hoort niet bij dit bedrijf.");
  if (t.includes("KIS_ONDERTEKEND_TOEKOMST")) throw new KisFout("De datum van ondertekening ligt in de toekomst.");
  if (t.includes("document_versie_een_concept")) throw new KisFout("Er is al een conceptversie. Maak die eerst definitief of schrap ze.");
  return vertaalDatabankfout(e);
}

/** SQL: nummer van de geldende (hoogste definitieve) versie, of null. */
const geldendeVersieSql = sql<number | null>`(select max(v.versienummer) from document_versie v
  where v.document_id = "document"."id" and v.bedrijf_id = "document"."bedrijf_id" and v.status = 'definitief')`;

/**
 * Filter "mag dit document zien", bovenop de bedrijfsfilter. Zonder
 * beheerrecht: niet vervallen en minstens één definitieve versie. Vertrouwelijke
 * documenten enkel met "vertrouwelijk.lezen" (admin, BESLIST door Rob 2026-12-14).
 */
export function documentZichtbaar(ctx: BedrijfsContext): SQL | undefined {
  const vertrouwelijk = heeftRecht(ctx, "vertrouwelijk.lezen") ? undefined : eq(document.vertrouwelijk, false);
  if (magBibliotheekBeheren(ctx)) return vertrouwelijk;
  return and(vertrouwelijk, isNull(document.vervallenOp), sql`${geldendeVersieSql} is not null`);
}

async function leesDocument(tx: Tx, ctx: BedrijfsContext, id: string, vergrendel = false) {
  if (!UUID.test(id)) return undefined;
  const q = tx.select().from(document).where(and(eq(document.id, id), eq(document.bedrijfId, ctx.bedrijf.id), documentZichtbaar(ctx)));
  const [r] = await (vergrendel ? q.for("update") : q);
  return r;
}

/* ------------------------------------------------------------------ */
/* Invoer                                                              */
/* ------------------------------------------------------------------ */

export interface VersieOpties {
  /** Meteen definitief maken (anders blijft het een concept). */
  definitief?: boolean;
  /** Wat is er gewijzigd (optioneel). */
  wijziging?: string | null;
  /** Eigen versielabel van de klant (optioneel), bv. "2.1" of "rev. B". */
  versielabel?: string | null;
  /** Stap 7: ondertekend door (persoon van het bedrijf) en datum, optioneel. */
  ondertekendDoorId?: string | null;
  ondertekendOp?: string | null;
}

/** Controleert de (optionele) ondertekening. Een datum in de toekomst weigert ook de databank. */
export function controleerOndertekening(o: { ondertekendDoorId?: string | null; ondertekendOp?: string | null }) {
  const door = (o.ondertekendDoorId ?? "").trim() || null;
  if (door && !UUID.test(door)) throw new KisFout("Kies een geldige persoon voor de ondertekening.");
  const op = controleerDatum(o.ondertekendOp, "Datum van ondertekening");
  if (op && op > vandaag()) throw new KisFout("De datum van ondertekening ligt in de toekomst.");
  return { ondertekendDoorId: door, ondertekendOp: op };
}

function vereisBestand(b: NieuwBestand | null | undefined): NieuwBestand {
  if (!b || b.inhoud.byteLength === 0) throw new KisFout("Kies een bestand. Een document bestaat altijd uit minstens één bestand.");
  return b;
}

async function nieuweVersieInTx(
  tx: Tx, ctx: BedrijfsContext, documentId: string, bestandId: string, opties: VersieOpties,
): Promise<{ id: string; versienummer: number }> {
  const [v] = await tx.insert(documentVersie).values({
    bedrijfId: ctx.bedrijf.id, documentId, bestandId, wijziging: controleerWijziging(opties.wijziging),
    versielabel: controleerVersielabel(opties.versielabel),
    ...controleerOndertekening(opties),
    // versienummer zet de databank zelf (trigger); deze waarde wordt overschreven.
    versienummer: 0, aangemaaktDoor: ctx.gebruiker.id,
  }).returning({ id: documentVersie.id, versienummer: documentVersie.versienummer });
  await registreerGebruikInTx(tx, ctx, bestandId, EIGENAAR_VERSIE, v.id);
  if (opties.definitief) {
    await tx.update(documentVersie).set({ status: "definitief", definitiefDoor: ctx.gebruiker.id, definitiefOp: new Date(), titelVastgesteld: "" })
      .where(eq(documentVersie.id, v.id));
  }
  return v;
}

/**
 * Nieuw document met een eerste versie (concept of meteen definitief).
 * Document, versie en bestand worden samen bewaard of helemaal niet.
 */
export async function maakDocument(
  ctx: BedrijfsContext, invoer: DocumentInvoer, inhoud: NieuwBestand | null, opties: VersieOpties = {},
): Promise<{ id: string; nummer: string }> {
  vereisRecht(ctx, "bibliotheek.beheren");
  const g = controleerDocument(invoer); // eerst: zonder geldige gegevens wordt ook geen bestand opgeslagen
  vereisVertrouwelijkRecht(ctx, g.vertrouwelijk);
  controleerWijziging(opties.wijziging);
  controleerVersielabel(opties.versielabel);
  controleerOndertekening(opties);
  const b = vereisBestand(inhoud);
  return metNieuweBestanden(ctx, [b], async (tx, [bestandId]) => {
    const [d] = await tx.insert(document).values({
      bedrijfId: ctx.bedrijf.id, ...g,
      // jaar en volgnummer zet de databank zelf (trigger).
      jaar: 0, volgnummer: 0, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: document.id, jaar: document.jaar, volgnummer: document.volgnummer });
    await nieuweVersieInTx(tx, ctx, d.id, bestandId, opties);
    return { id: d.id, nummer: documentNummer(d) };
  }).catch(vertaalDocumentfout);
}

/** Nieuwe versie bij een bestaand document. Er kan maar één concept tegelijk zijn. */
export async function voegVersieToe(
  ctx: BedrijfsContext, documentId: string, inhoud: NieuwBestand | null, opties: VersieOpties = {},
): Promise<{ versienummer: number }> {
  vereisRecht(ctx, "bibliotheek.beheren");
  if (!UUID.test(documentId)) throw new KisFout("Onbekend document.");
  controleerWijziging(opties.wijziging);
  controleerVersielabel(opties.versielabel);
  controleerOndertekening(opties);
  const b = vereisBestand(inhoud);
  return metNieuweBestanden(ctx, [b], async (tx, [bestandId]) => {
    const d = await leesDocument(tx, ctx, documentId, true);
    if (!d) throw new KisFout("Onbekend document.");
    if (d.vervallenOp) throw new KisFout("Dit document is vervallen. Neem het eerst opnieuw in gebruik.");
    const v = await nieuweVersieInTx(tx, ctx, d.id, bestandId, opties);
    await tx.update(document).set({ gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(document.id, d.id));
    return { versienummer: v.versienummer };
  }).catch(vertaalDocumentfout);
}

type Ondertekening = { ondertekendDoorId?: string | null; ondertekendOp?: string | null };

async function wijzigConcept(ctx: BedrijfsContext, versieId: string, status: "definitief" | "geschrapt", ondertekening?: Ondertekening) {
  vereisRecht(ctx, "bibliotheek.beheren");
  if (!UUID.test(versieId)) throw new KisFout("Onbekende versie.");
  const o = ondertekening ? controleerOndertekening(ondertekening) : null;
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [v] = await tx.select().from(documentVersie)
      .where(and(eq(documentVersie.id, versieId), eq(documentVersie.bedrijfId, ctx.bedrijf.id))).for("update");
    if (!v) throw new KisFout("Onbekende versie.");
    if (v.status !== "concept") throw new KisFout("Enkel een concept kan definitief gemaakt of geschrapt worden.");
    const nu = new Date();
    // Ondertekening meegegeven bij het definitief maken: eerst invullen (enkel lege velden aanvullen of overschrijven met een waarde).
    if (o && (o.ondertekendDoorId || o.ondertekendOp)) {
      await tx.update(documentVersie).set({
        ondertekendDoorId: o.ondertekendDoorId ?? v.ondertekendDoorId, ondertekendOp: o.ondertekendOp ?? v.ondertekendOp,
      }).where(eq(documentVersie.id, versieId));
    }
    // Tijdstip en vastgestelde titel zet de databank zelf (trigger).
    await tx.update(documentVersie).set(status === "definitief"
      ? { status, definitiefOp: nu, definitiefDoor: ctx.gebruiker.id, titelVastgesteld: "" }
      : { status, geschraptOp: nu, geschraptDoor: ctx.gebruiker.id })
      .where(eq(documentVersie.id, versieId));
    await tx.update(document).set({ gewijzigdOp: nu, gewijzigdDoor: ctx.gebruiker.id }).where(eq(document.id, v.documentId));
  }).catch(vertaalDocumentfout);
}

/** Concept wordt de nieuwe geldende versie. Vanaf nu onveranderlijk. */
export function maakVersieDefinitief(ctx: BedrijfsContext, versieId: string, ondertekening?: Ondertekening) {
  return wijzigConcept(ctx, versieId, "definitief", ondertekening);
}

/** Concept wordt geschrapt (blijft in de historiek voor beheerders; het bestand wordt niet meer vastgehouden). */
export function schrapConcept(ctx: BedrijfsContext, versieId: string) {
  return wijzigConcept(ctx, versieId, "geschrapt");
}

/** Actuele gegevens van het document wijzigen (titel, soort ...). De versies veranderen niet. */
export async function wijzigDocument(ctx: BedrijfsContext, id: string, invoer: DocumentInvoer) {
  vereisRecht(ctx, "bibliotheek.beheren");
  const g = controleerDocument(invoer);
  vereisVertrouwelijkRecht(ctx, g.vertrouwelijk);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const d = await leesDocument(tx, ctx, id, true);
    if (!d) throw new KisFout("Onbekend document.");
    await tx.update(document).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id }).where(eq(document.id, d.id));
  }).catch(vertaalDocumentfout);
}

/** Document laten vervallen (niet meer geldig). Alle versies blijven raadpleegbaar voor beheerders. */
export async function laatVervallen(ctx: BedrijfsContext, id: string, reden?: string | null) {
  vereisRecht(ctx, "bibliotheek.beheren");
  const r = controleerVervalReden(reden);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const d = await leesDocument(tx, ctx, id, true);
    if (!d) throw new KisFout("Onbekend document.");
    if (d.vervallenOp) return;
    await tx.update(document).set({ vervallenOp: new Date(), vervallenDoor: ctx.gebruiker.id, vervallenReden: r })
      .where(eq(document.id, d.id));
  }).catch(vertaalDocumentfout);
}

export async function neemOpnieuwInGebruik(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "bibliotheek.beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const d = await leesDocument(tx, ctx, id, true);
    if (!d) throw new KisFout("Onbekend document.");
    if (!d.vervallenOp) return;
    await tx.update(document).set({ vervallenOp: null, vervallenDoor: null, vervallenReden: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(eq(document.id, d.id));
  }).catch(vertaalDocumentfout);
}

/* ------------------------------------------------------------------ */
/* Lezen                                                               */
/* ------------------------------------------------------------------ */

export interface DocumentFilter {
  /** Zoekt in titel en omschrijving, of op nummer (DOC-2026-7 of 2026-7). */
  zoek?: string;
  soort?: string;
  /** "documenten" (zonder sjablonen, standaard), "sjablonen" of "alles". */
  weergave?: "documenten" | "sjablonen" | "alles";
  status?: DocumentStatus | "";
  hoofdstuk?: string;
  limiet?: number;
}

function zoekPatroon(t: string) {
  return `%${t.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
}

/** Documenten die de gebruiker mag zien, met de geldende versie. Altijd enkel het actieve bedrijf. */
export async function lijstDocumenten(ctx: BedrijfsContext, filter: DocumentFilter = {}) {
  vereisRecht(ctx, "bibliotheek.lezen");
  const voorwaarden: (SQL | undefined)[] = [eq(document.bedrijfId, ctx.bedrijf.id), documentZichtbaar(ctx)];
  const zoek = (filter.zoek ?? "").trim().slice(0, 200);
  if (zoek) {
    const nr = /^(?:DOC[-\s]?)?(\d{4})[-\s](\d{1,6})$/i.exec(zoek);
    voorwaarden.push(nr
      ? and(eq(document.jaar, Number(nr[1])), eq(document.volgnummer, Number(nr[2])))
      : or(ilike(document.titel, zoekPatroon(zoek)), ilike(document.omschrijving, zoekPatroon(zoek))));
  }
  const weergave = filter.weergave ?? "documenten";
  if (weergave === "sjablonen") voorwaarden.push(eq(document.soort, SOORT_SJABLOON));
  else if (weergave === "documenten") voorwaarden.push(sql`${document.soort} <> ${SOORT_SJABLOON}`);
  if (filter.soort && /^[a-z0-9_]{1,40}$/.test(filter.soort)) voorwaarden.push(eq(document.soort, filter.soort));
  if (filter.hoofdstuk) voorwaarden.push(eq(document.hoofdstuk, filter.hoofdstuk));
  // Standaard geen vervallen documenten; enkel als daar uitdrukkelijk om gevraagd wordt.
  if (filter.status === "vervallen") voorwaarden.push(isNotNull(document.vervallenOp));
  else {
    voorwaarden.push(isNull(document.vervallenOp));
    if (filter.status === "geldig") voorwaarden.push(sql`${geldendeVersieSql} is not null`);
    if (filter.status === "concept") voorwaarden.push(sql`${geldendeVersieSql} is null`);
  }

  const limiet = Math.min(Math.max(filter.limiet ?? 300, 1), 500);
  const beheer = magBibliotheekBeheren(ctx);
  const rijen = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: document.id, jaar: document.jaar, volgnummer: document.volgnummer, titel: document.titel,
      soort: document.soort, hoofdstuk: document.hoofdstuk, vertrouwelijk: document.vertrouwelijk,
      herzienTegen: document.herzienTegen, vervallenOp: document.vervallenOp, gewijzigdOp: document.gewijzigdOp,
      geldendeVersie: geldendeVersieSql,
      openConcept: sql<boolean>`exists (select 1 from document_versie v where v.document_id = "document"."id"
        and v.bedrijf_id = "document"."bedrijf_id" and v.status = 'concept')`,
    })
      .from(document)
      .where(and(...voorwaarden))
      .orderBy(asc(document.titel), asc(document.jaar), asc(document.volgnummer))
      .limit(limiet));
  return rijen.map((r) => ({
    ...r, nummer: documentNummer(r), status: documentStatus(r),
    // Zonder beheerrecht verklappen we niet dat er een concept klaarstaat.
    openConcept: beheer ? r.openConcept : false,
  }));
}

/**
 * Eén document met zijn versies, of null als het niet bestaat in het actieve
 * bedrijf of als de gebruiker het niet mag zien (we verklappen niet welk van beide).
 * Zonder beheerrecht: enkel de definitieve versies.
 */
export async function haalDocument(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "bibliotheek.lezen");
  if (!UUID.test(id)) return null;
  const beheer = magBibliotheekBeheren(ctx);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const d = await leesDocument(tx, ctx, id);
    if (!d) return null;
    const naamVan = async (uid: string | null) => {
      if (!uid) return "";
      const [r] = await tx.select({ naam: user.name }).from(user).where(eq(user.id, uid));
      return r?.naam ?? "";
    };
    const versies = await tx.select({
      id: documentVersie.id, versienummer: documentVersie.versienummer, status: documentVersie.status,
      wijziging: documentVersie.wijziging, versielabel: documentVersie.versielabel, titelVastgesteld: documentVersie.titelVastgesteld,
      aangemaaktOp: documentVersie.aangemaaktOp, auteur: user.name,
      ondertekendDoorId: documentVersie.ondertekendDoorId, ondertekendOp: documentVersie.ondertekendOp,
      ondertekendDoorNaam: sql<string | null>`(select p.voornaam || ' ' || p.achternaam from persoon p
        where p.id = "document_versie"."ondertekend_door_id" and p.bedrijf_id = "document_versie"."bedrijf_id")`,
      definitiefOp: documentVersie.definitiefOp, definitiefDoor: documentVersie.definitiefDoor,
      geschraptOp: documentVersie.geschraptOp, geschraptDoor: documentVersie.geschraptDoor,
      bestandId: bestand.id, bestandNaam: bestand.naam, mimeType: bestand.mimeType, grootte: bestand.grootte, sha256: bestand.sha256,
    })
      .from(documentVersie)
      .innerJoin(bestand, and(eq(bestand.id, documentVersie.bestandId), eq(bestand.bedrijfId, documentVersie.bedrijfId)))
      .innerJoin(user, eq(user.id, documentVersie.aangemaaktDoor))
      .where(and(eq(documentVersie.documentId, d.id), eq(documentVersie.bedrijfId, ctx.bedrijf.id)))
      .orderBy(desc(documentVersie.versienummer));
    const geldendeVersie = versies.filter((v) => v.status === "definitief").reduce<number | null>((m, v) => Math.max(m ?? 0, v.versienummer), null);
    // BESLIST door Rob (2026-12-14): zonder beheerrecht enkel de geldende versie.
    const zichtbareVersies = beheer ? versies : versies.filter((v) => v.status === "definitief" && v.versienummer === geldendeVersie);
    const metNamen = await Promise.all(zichtbareVersies.map(async (v) => ({
      ...v, definitiefDoorNaam: await naamVan(v.definitiefDoor), geschraptDoorNaam: await naamVan(v.geschraptDoor),
    })));
    return {
      ...d, nummer: documentNummer(d), geldendeVersie, status: documentStatus({ vervallenOp: d.vervallenOp, geldendeVersie }),
      versies: metNamen,
      auteur: await naamVan(d.aangemaaktDoor), gewijzigdDoorNaam: await naamVan(d.gewijzigdDoor), vervallenDoorNaam: await naamVan(d.vervallenDoor),
      magBeheren: beheer,
    };
  });
}

/**
 * Documenten die een hoofdstuk toont (bv. basisdocumenten in het
 * bedrijfsprofiel). Leest dezelfde documenten als de bibliotheek, met
 * dezelfde zichtbaarheidsregels; er bestaat geen kopie.
 */
export async function documentenVanHoofdstuk(ctx: BedrijfsContext, hoofdstuk: string) {
  if (!heeftRecht(ctx, "bibliotheek.lezen")) throw new GeenToegang();
  return lijstDocumenten(ctx, { hoofdstuk, weergave: "alles" });
}
