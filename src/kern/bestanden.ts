/**
 * Bestanden: opladen, openen, verwijderen (markeren) en gebruik registreren.
 *
 * - Elk bestand hoort bij precies één bedrijf en wordt één keer opgeslagen.
 * - Onderdelen (logboekitem, melding, document ...) verwijzen naar een bestand
 *   via bestand_gebruik. Zolang een te bewaren gebruik actief is, kan het
 *   bestand niet verwijderd worden. Dat controleert ook de databank.
 * - Openen gebeurt altijd via KIS, na rechtencontrole. Er bestaan geen
 *   publieke links.
 * - Fysiek wissen bestaat nog niet (komt later via bewaarbeheer).
 */
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { bestand, bestandGebruik, user } from "@/db/schema";
import { heeftRecht } from "./rechten";
import { getOpslag, maakSleutel } from "./opslag";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";

/** VOORSTEL: maximale grootte per bestand. */
export const MAX_GROOTTE = 25 * 1024 * 1024;

/**
 * VOORSTEL: toegelaten bestandstypes. Het type wordt bepaald door KIS (op
 * basis van extensie én inhoud), niet door wat de browser meestuurt.
 */
const TYPES: Record<string, { mime: string; handtekening?: (b: Uint8Array) => boolean }> = {
  pdf: { mime: "application/pdf", handtekening: (b) => begintMet(b, [0x25, 0x50, 0x44, 0x46]) },
  jpg: { mime: "image/jpeg", handtekening: (b) => begintMet(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: "image/jpeg", handtekening: (b) => begintMet(b, [0xff, 0xd8, 0xff]) },
  png: { mime: "image/png", handtekening: (b) => begintMet(b, [0x89, 0x50, 0x4e, 0x47]) },
  webp: { mime: "image/webp", handtekening: (b) => begintMet(b, [0x52, 0x49, 0x46, 0x46]) && tekst(b, 8, 4) === "WEBP" },
  heic: { mime: "image/heic", handtekening: (b) => tekst(b, 4, 4) === "ftyp" },
  heif: { mime: "image/heif", handtekening: (b) => tekst(b, 4, 4) === "ftyp" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", handtekening: isZip },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", handtekening: isZip },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", handtekening: isZip },
  odt: { mime: "application/vnd.oasis.opendocument.text", handtekening: isZip },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", handtekening: isZip },
  doc: { mime: "application/msword", handtekening: isOle },
  xls: { mime: "application/vnd.ms-excel", handtekening: isOle },
  ppt: { mime: "application/vnd.ms-powerpoint", handtekening: isOle },
  txt: { mime: "text/plain; charset=utf-8", handtekening: geenBinair },
  csv: { mime: "text/csv; charset=utf-8", handtekening: geenBinair },
};
export const TOEGELATEN_EXTENSIES = Object.keys(TYPES);

function begintMet(b: Uint8Array, h: number[]) { return h.every((x, i) => b[i] === x); }
function tekst(b: Uint8Array, van: number, lengte: number) { return String.fromCharCode(...b.slice(van, van + lengte)); }
function isZip(b: Uint8Array) { return begintMet(b, [0x50, 0x4b, 0x03, 0x04]); }
function isOle(b: Uint8Array) { return begintMet(b, [0xd0, 0xcf, 0x11, 0xe0]); }
function geenBinair(b: Uint8Array) { return !b.slice(0, 8192).includes(0); }

/** Veilige weergavenaam: geen mappen, geen stuurtekens, niet te lang. */
export function schoneNaam(naam: string): string {
  const basis = naam.split(/[\\/]/).pop() ?? "";
  const schoon = basis.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "_").trim().slice(0, 200);
  return schoon || "bestand";
}

/** Bepaalt het type op basis van extensie en inhoud. Gooit een KisFout als het niet klopt. */
export function bepaalType(naam: string, inhoud: Uint8Array): string {
  const ext = naam.includes(".") ? naam.split(".").pop()!.toLowerCase() : "";
  const t = TYPES[ext];
  if (!t) throw new KisFout(`Dit bestandstype is niet toegelaten. Toegelaten: ${TOEGELATEN_EXTENSIES.join(", ")}.`);
  if (t.handtekening && !t.handtekening(inhoud)) {
    throw new KisFout("De inhoud van het bestand past niet bij de extensie. Controleer het bestand.");
  }
  return t.mime;
}

/** Vertaalt een databankweigering naar een begrijpelijke boodschap. */
export function vertaalDatabankfout(e: unknown): never {
  const tekstFout = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (tekstFout.includes("KIS_BESTAND_IN_GEBRUIK")) {
    throw new KisFout("Dit bestand wordt nog gebruikt en kan niet verwijderd worden.");
  }
  if (tekstFout.includes("KIS_BESTAND_VERWIJDERD")) {
    throw new KisFout("Dit bestand is verwijderd en kan niet meer gekoppeld worden.");
  }
  if (tekstFout.includes("KIS_LOGBOEK_GEKOPPELD")) {
    throw new KisFout("Dit logboekitem is gekoppeld aan een ander onderdeel en kan niet verwijderd worden. Archiveer het eventueel.");
  }
  if (tekstFout.includes("KIS_CATEGORIE_ONGELDIG")) {
    throw new KisFout("Deze categorie bestaat niet (meer) of is uitgeschakeld. Kies een andere categorie.");
  }
  if (tekstFout.includes("KIS_LOGBOEK_GEARCHIVEERD")) {
    throw new KisFout("Dit logboekitem is gearchiveerd. Herstel het eerst.");
  }
  if (tekstFout.includes("KIS_LOGBOEK_VERWIJDERD") || tekstFout.includes("KIS_LOGBOEK_ONBEKEND")) {
    throw new KisFout("Dit logboekitem is verwijderd.");
  }
  throw e;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ */

export interface NieuwBestand { naam: string; inhoud: Uint8Array }

interface GecontroleerdBestand { naam: string; mimeType: string; sha256: string; inhoud: Uint8Array }

/** Controleert grootte, naam en type, zonder iets op te slaan. Gooit een KisFout als het niet klopt. */
export function controleerBestand(invoer: NieuwBestand): GecontroleerdBestand {
  const naam = schoneNaam(invoer.naam);
  if (invoer.inhoud.byteLength === 0) throw new KisFout(`Het bestand "${naam}" is leeg.`);
  if (invoer.inhoud.byteLength > MAX_GROOTTE) {
    throw new KisFout(`Het bestand "${naam}" is te groot (maximaal ${MAX_GROOTTE / 1024 / 1024} MB).`);
  }
  const mimeType = bepaalType(naam, invoer.inhoud);
  const sha256 = createHash("sha256").update(invoer.inhoud).digest("hex");
  return { naam, mimeType, sha256, inhoud: invoer.inhoud };
}

/**
 * Bewaart een of meer bestanden en voert daarna, in dezelfde transactie als
 * de registratie van die bestanden, het werk uit (bv. een logboekitem
 * aanmaken en de bijlagen koppelen). Lukt iets niet, dan wordt niets
 * geregistreerd en ruimen we de opgeslagen inhoud weer op.
 *
 * Alle bestanden worden eerst gecontroleerd: één fout bestand en er wordt
 * niets bewaard.
 */
export async function metNieuweBestanden<T>(
  ctx: BedrijfsContext, invoeren: NieuwBestand[], werk: (tx: Tx, bestandIds: string[]) => Promise<T>,
): Promise<T> {
  if (invoeren.length > 0) vereisRecht(ctx, "bestanden.opladen");
  const gecontroleerd = invoeren.map(controleerBestand);
  const opslag = getOpslag();
  const sleutels: string[] = [];
  try {
    for (const b of gecontroleerd) {
      const sleutel = maakSleutel(ctx.bedrijf.id);
      await opslag.bewaar(sleutel, b.inhoud);
      sleutels.push(sleutel);
    }
    return await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
      const ids: string[] = [];
      for (const [i, b] of gecontroleerd.entries()) {
        const [r] = await tx.insert(bestand).values({
          bedrijfId: ctx.bedrijf.id, opslagSleutel: sleutels[i], naam: b.naam, mimeType: b.mimeType,
          grootte: b.inhoud.byteLength, sha256: b.sha256, opgeladenDoor: ctx.gebruiker.id,
        }).returning({ id: bestand.id });
        ids.push(r.id);
      }
      return werk(tx, ids);
    });
  } catch (e) {
    // Geen databankrij: de inhoud is nergens geregistreerd en mag weg.
    for (const sleutel of sleutels) await opslag.ruimMislukteUploadOp(sleutel).catch(() => {});
    throw e;
  }
}

/** Laadt een bestand op in het actieve bedrijf. Geeft het nieuwe bestands-id terug. */
export async function laadBestandOp(ctx: BedrijfsContext, invoer: NieuwBestand): Promise<string> {
  vereisRecht(ctx, "bestanden.opladen");
  return metNieuweBestanden(ctx, [invoer], async (_tx, [id]) => id);
}

/**
 * Mag deze gebruiker dit bestand openen? Nu: met het recht "alle bestanden"
 * of als je het zelf opgeladen hebt (en het niet verwijderd is). Vanaf de
 * volgende hoofdstukken: ook wie het onderdeel mag zien dat het bestand gebruikt.
 */
function magOpenen(ctx: BedrijfsContext, b: { opgeladenDoor: string; verwijderdOp: Date | null }): boolean {
  if (heeftRecht(ctx, "bestanden.alle_lezen")) return true;
  return b.opgeladenDoor === ctx.gebruiker.id && !b.verwijderdOp;
}

/**
 * Stap 3: een bestand is ook te openen als het een actieve bijlage is van een
 * logboekitem dat de gebruiker mag zien (zonder recht op vertrouwelijke items: niet de
 * vertrouwelijke items van anderen). Zo ziet een melder ook een foto die een verwerker bij zijn
 * item voegde.
 */
async function zichtbaarViaLogboek(tx: Tx, ctx: BedrijfsContext, bestandId: string): Promise<boolean> {
  const alles = heeftRecht(ctx, "vertrouwelijk.lezen");
  const [r] = await tx.execute<{ ok: boolean }>(sql`select exists (
      select 1 from bestand_gebruik g
      join logboekitem l on l.id::text = g.eigenaar_id and l.bedrijf_id = g.bedrijf_id
      where g.bestand_id = ${bestandId}::uuid and g.eigenaar_type = 'logboekitem'
        and g.beeindigd_op is null and g.bedrijf_id = ${ctx.bedrijf.id}::uuid
        and (l.verwijderd_op is null or ${heeftRecht(ctx, "logboek.verwerken")})
        and (l.aangemaakt_door = ${ctx.gebruiker.id} or (${heeftRecht(ctx, "logboek.lezen")} and (${alles} or not l.vertrouwelijk)))
    ) as ok`);
  return !!r?.ok;
}

/**
 * Stap 6: een bestand is ook te openen als het de inhoud is van een
 * documentversie die de gebruiker mag zien. Zonder beheerrecht op de
 * bibliotheek: enkel de geldende versie van niet-vertrouwelijke, niet-vervallen documenten.
 */
async function zichtbaarViaDocument(tx: Tx, ctx: BedrijfsContext, bestandId: string): Promise<boolean> {
  if (!heeftRecht(ctx, "bibliotheek.lezen")) return false;
  const beheer = heeftRecht(ctx, "bibliotheek.beheren");
  const vertrouwelijk = heeftRecht(ctx, "vertrouwelijk.lezen");
  const [r] = await tx.execute<{ ok: boolean }>(sql`select exists (
      select 1 from document_versie v
      join document d on d.id = v.document_id and d.bedrijf_id = v.bedrijf_id
      where v.bestand_id = ${bestandId}::uuid and v.bedrijf_id = ${ctx.bedrijf.id}::uuid
        and (${vertrouwelijk} or not d.vertrouwelijk)
        and (${beheer} or (v.status = 'definitief' and d.vervallen_op is null
          and v.versienummer = (select max(w.versienummer) from document_versie w
                                where w.document_id = v.document_id and w.status = 'definitief')))
    ) as ok`);
  return !!r?.ok;
}

/**
 * Stap 8: een bestand is ook te openen als het een actieve bijlage is van een
 * actie die de gebruiker mag zien: met de module acties op zien, of als
 * verantwoordelijke van die actie (Mijn taken).
 */
async function zichtbaarViaActie(tx: Tx, ctx: BedrijfsContext, bestandId: string): Promise<boolean> {
  const [r] = await tx.execute<{ ok: boolean }>(sql`select exists (
      select 1 from bestand_gebruik g
      join actie a on a.id::text = g.eigenaar_id and a.bedrijf_id = g.bedrijf_id
      where g.bestand_id = ${bestandId}::uuid and g.eigenaar_type = 'actie'
        and g.beeindigd_op is null and g.bedrijf_id = ${ctx.bedrijf.id}::uuid and a.verwijderd_op is null
        and (${heeftRecht(ctx, "acties.lezen")} or exists (select 1 from persoon p
             where p.id = a.verantwoordelijke_id and p.gebruiker_id = ${ctx.gebruiker.id}))
    ) as ok`);
  return !!r?.ok;
}

/**
 * Stap 7: het huidige logo van het bedrijf is zichtbaar voor iedereen met
 * toegang tot het bedrijf (het staat in de kopbalk). Een vroeger logo niet.
 */
async function isHuidigLogo(tx: Tx, ctx: BedrijfsContext, bestandId: string): Promise<boolean> {
  const [r] = await tx.execute<{ ok: boolean }>(sql`select exists (
      select 1 from bedrijf where id = ${ctx.bedrijf.id}::uuid and logo_bestand_id = ${bestandId}::uuid) as ok`);
  return !!r?.ok;
}

/** Bestanden die de gebruiker mag zien, nieuwste eerst, met het aantal actieve gebruiken. */
export async function lijstBestanden(ctx: BedrijfsContext, opties: { metVerwijderd?: boolean } = {}) {
  vereisRecht(ctx, "bestanden.opladen");
  const alles = heeftRecht(ctx, "bestanden.alle_lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: bestand.id, naam: bestand.naam, mimeType: bestand.mimeType, grootte: bestand.grootte,
      opgeladenOp: bestand.opgeladenOp, opgeladenDoor: bestand.opgeladenDoor, opgeladenDoorNaam: user.name,
      verwijderdOp: bestand.verwijderdOp,
      inGebruik: sql<number>`(select count(*)::int from bestand_gebruik g where g.bestand_id = ${bestand.id} and g.beeindigd_op is null and g.te_bewaren)`,
    })
      .from(bestand)
      .innerJoin(user, eq(user.id, bestand.opgeladenDoor))
      .where(and(
        eq(bestand.bedrijfId, ctx.bedrijf.id),
        isNull(bestand.fysiekVerwijderdOp),
        opties.metVerwijderd && alles ? undefined : isNull(bestand.verwijderdOp),
        alles ? undefined : eq(bestand.opgeladenDoor, ctx.gebruiker.id),
      ))
      .orderBy(desc(bestand.opgeladenOp))
      .limit(500));
}

/**
 * Haalt een bestand op voor download. Geeft null als het niet bestaat in het
 * actieve bedrijf of als de gebruiker het niet mag openen: we verklappen niet
 * of een bestand bestaat.
 */
export async function bestandVoorDownload(ctx: BedrijfsContext, id: string) {
  if (!UUID.test(id)) return null;
  const b = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.select().from(bestand).where(and(eq(bestand.id, id), eq(bestand.bedrijfId, ctx.bedrijf.id)));
    if (!r || r.fysiekVerwijderdOp) return null;
    if (!magOpenen(ctx, r) && !(await isHuidigLogo(tx, ctx, r.id))
      && !(await zichtbaarViaLogboek(tx, ctx, r.id)) && !(await zichtbaarViaDocument(tx, ctx, r.id))
      && !(await zichtbaarViaActie(tx, ctx, r.id))) return null;
    return r;
  });
  if (!b) return null;
  const stroom = await getOpslag().lees(b.opslagSleutel);
  return { naam: b.naam, mimeType: b.mimeType, grootte: b.grootte, stroom };
}

/**
 * Gewone verwijderfunctie: markeert het bestand als verwijderd (inhoud blijft
 * bewaard). Kan enkel als niets het bestand nog gebruikt. Toegelaten voor wie
 * het opgeladen heeft en voor bedrijfsbeheerders.
 */
export async function verwijderBestand(ctx: BedrijfsContext, id: string) {
  if (!UUID.test(id)) throw new KisFout("Onbekend bestand.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [b] = await tx.select().from(bestand)
      .where(and(eq(bestand.id, id), eq(bestand.bedrijfId, ctx.bedrijf.id))).for("update");
    if (!b || !magOpenen(ctx, b)) throw new KisFout("Onbekend bestand.");
    if (b.opgeladenDoor !== ctx.gebruiker.id && !heeftRecht(ctx, "bedrijf.instellingen")) {
      throw new GeenToegang("Enkel wie het bestand opgeladen heeft of een bedrijfsbeheerder kan het verwijderen.");
    }
    if (b.verwijderdOp) return;
    await tx.update(bestand).set({ verwijderdOp: new Date(), verwijderdDoor: ctx.gebruiker.id }).where(eq(bestand.id, id));
  }).catch(vertaalDatabankfout);
}

/* ------------------------------------------------------------------ */
/* Bestandsgebruik: voor de volgende hoofdstukken                      */
/* ------------------------------------------------------------------ */

/**
 * Registreert dat een onderdeel een bestand gebruikt. Hoofdstukken roepen dit
 * aan nadat ze zelf gecontroleerd hebben dat de gebruiker het onderdeel mag
 * wijzigen. Voorbeeld: registreerGebruik(ctx, bestandId, "logboekitem", itemId).
 */
export async function registreerGebruik(
  ctx: BedrijfsContext, bestandId: string, eigenaarType: string, eigenaarId: string, teBewaren = true,
) {
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    registreerGebruikInTx(tx, ctx, bestandId, eigenaarType, eigenaarId, teBewaren)).catch(vertaalDatabankfout);
}

/** Zoals registreerGebruik, maar binnen een lopende transactie (bv. samen met het aanmaken van het onderdeel). */
export async function registreerGebruikInTx(
  tx: Tx, ctx: BedrijfsContext, bestandId: string, eigenaarType: string, eigenaarId: string, teBewaren = true,
): Promise<string> {
  if (!UUID.test(bestandId)) throw new KisFout("Onbekend bestand.");
  if (!/^[a-z_]{2,40}$/.test(eigenaarType) || !eigenaarId || eigenaarId.length > 100) {
    throw new KisFout("Ongeldig onderdeel.");
  }
  const [b] = await tx.select({ id: bestand.id, opgeladenDoor: bestand.opgeladenDoor, verwijderdOp: bestand.verwijderdOp })
    .from(bestand).where(and(eq(bestand.id, bestandId), eq(bestand.bedrijfId, ctx.bedrijf.id)));
  if (!b || !magOpenen(ctx, b)) throw new KisFout("Onbekend bestand.");
  const [bestaand] = await tx.select({ id: bestandGebruik.id }).from(bestandGebruik).where(and(
    eq(bestandGebruik.bestandId, bestandId), eq(bestandGebruik.eigenaarType, eigenaarType),
    eq(bestandGebruik.eigenaarId, eigenaarId), isNull(bestandGebruik.beeindigdOp)));
  if (bestaand) return bestaand.id;
  const [r] = await tx.insert(bestandGebruik).values({
    bedrijfId: ctx.bedrijf.id, bestandId, eigenaarType, eigenaarId, teBewaren, toegevoegdDoor: ctx.gebruiker.id,
  }).returning({ id: bestandGebruik.id });
  return r.id;
}

/** Beëindigt een gebruik (bv. bijlage losgekoppeld). De historiek blijft bewaard. */
export async function beeindigGebruik(ctx: BedrijfsContext, gebruikId: string) {
  if (!UUID.test(gebruikId)) throw new KisFout("Onbekend gebruik.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.update(bestandGebruik).set({ beeindigdOp: new Date(), beeindigdDoor: ctx.gebruiker.id })
      .where(and(eq(bestandGebruik.id, gebruikId), eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), isNull(bestandGebruik.beeindigdOp))));
}

/** Actieve gebruiken van een lijst bestanden (voor schermen). */
export async function gebruikenVan(ctx: BedrijfsContext, bestandIds: string[]) {
  vereisRecht(ctx, "bestanden.alle_lezen");
  const ids = bestandIds.filter((i) => UUID.test(i));
  if (ids.length === 0) return [];
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select().from(bestandGebruik)
      .where(and(eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), inArray(bestandGebruik.bestandId, ids), isNull(bestandGebruik.beeindigdOp))));
}

/**
 * Voorbereiding bewaarbeheer: mag de inhoud van dit bestand ooit fysiek weg?
 * Enkel als geen enkel actief, te bewaren gebruik bestaat. (Bewaartermijnen
 * en lopende dossiers komen er later bij.)
 */
export async function magFysiekVerwijderdWorden(ctx: BedrijfsContext, bestandId: string): Promise<boolean> {
  vereisRecht(ctx, "bedrijf.instellingen");
  if (!UUID.test(bestandId)) return false;
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.execute<{ in_gebruik: boolean }>(sql`select kis_bestand_in_gebruik(${bestandId}::uuid) as in_gebruik`);
    return r ? !r.in_gebruik : false;
  });
}
