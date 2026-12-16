/**
 * Acties (stap 8): één actiemodel, opvolging, Mijn taken, logboek naar actie.
 *
 * Regels (BESLIST door Rob, 14/12/2026, zie actie-regels.ts):
 * - Een actie bestaat één keer. GPP, JAP, logboek, persoonsfiche en Mijn
 *   taken tonen dezelfde rij; een wijziging is overal tegelijk zichtbaar.
 * - Bekijken: module "Acties, GPP en JAP" op zien (acties.lezen).
 * - Beheren: module op bewerken (acties.beheren).
 * - De verantwoordelijke (persoon met eigen account) ziet de actie in Mijn
 *   taken en mag ze opvolgen (voortgang, status tot Uitgevoerd, notitie,
 *   bijlage), ook zonder niveau op de module. Deadline, verantwoordelijke
 *   en de rest wijzigen enkel met acties.beheren.
 * - Van logboek naar actie: logboek.verwerken én acties.beheren. De koppeling
 *   gebruikt de algemene koppeltabel; de actie bewaart een vaste bronvermelding.
 *
 * De databank bewaakt dezelfde regels (migratie 0021) en schrijft de historiek.
 */
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import {
  actie, actieBron, actieDomein, actieGebeurtenis, bestand, bestandGebruik, externeOrganisatie, koppeling, logboekitem, organisatieEenheid,
  persoon, plan, planopname, user,
} from "@/db/schema";
import { heeftRecht } from "./rechten";
import { metNieuweBestanden, registreerGebruikInTx, vertaalDatabankfout, type NieuwBestand } from "./bestanden";
import { leesItem } from "./logboek";
import { lijstDocumenten } from "./documenten";
import { logboekNummer, MAX_BIJLAGEN, MAX_BIJLAGEN_SAMEN } from "./logboek-regels";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import {
  actieNummer, controleerActie, effectiviteit, MAX_EVALUATIE, controleerNotitie, controleerReden, controleerVoortgang, deadlineVerstreken, achterstallig, isActieStatus,
  leesActieNummer, leesDatum, OPVOLG_STATUSSEN, planningOnvolledig, planNaam, UUID, vandaagInBelgie,
  CODEX_BOEKEN, functieNaam, leesVerantwoordelijke, standaardGeplandJaar, VERANTWOORDELIJKE_FUNCTIES,
  type ActieInvoer, type ActieStatus, type GecontroleerdeActie, type Verantwoordelijke,
} from "./actie-regels";

export const EIGENAAR_ACTIE = "actie";
export const KOPPEL_ACTIE = "actie";

export function magActiesLezen(ctx: BedrijfsContext) { return heeftRecht(ctx, "acties.lezen"); }
export function magActiesBeheren(ctx: BedrijfsContext) { return heeftRecht(ctx, "acties.beheren"); }

/** Vertaalt databankfouten van dit hoofdstuk naar een duidelijke boodschap. */
export function vertaalActiefout(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  const regels: [string, string][] = [
    ["KIS_PERSOON_INACTIEF", "Kies een actieve persoon uit het bedrijfsprofiel als verantwoordelijke."],
    ["actie_verantwoordelijke_fk", "Kies een persoon uit het bedrijfsprofiel als verantwoordelijke."],
    ["KIS_VERANTW_EENHEID", "Kies een bestaande vestiging of afdeling als verantwoordelijke."],
    ["KIS_VERANTW_EXTERN", "Kies een lopende externe organisatie als verantwoordelijke."],
    ["actie_verantw_eenheid_fk", "Kies een vestiging of afdeling van dit bedrijf als verantwoordelijke."],
    ["actie_verantw_extern_fk", "Kies een externe organisatie van dit bedrijf als verantwoordelijke."],
    ["KIS_EENHEID_OPGEHEVEN", "Deze vestiging of afdeling is opgeheven."],
    ["actie_eenheid_fk", "Onbekende vestiging of afdeling."],
    ["KIS_DOMEIN_ONGELDIG", "Dit domein bestaat niet (meer) of is uitgeschakeld."],
    ["actie_domein_fk", "Onbekend domein."],
    ["KIS_UITGEVOERD_TOEKOMST", "De datum van uitvoering ligt in de toekomst."],
    ["KIS_ACTIE_VERWIJDERD", "Deze actie is gewist."],
    ["KIS_ACTIE_ONBEKEND", "Deze actie bestaat niet (meer)."],
    ["KIS_GPP_OVERLAP", "Er bestaat al een globaal preventieplan voor (een deel van) deze periode."],
    ["KIS_GPP_JAP_BUITEN", "Het jaar van het jaaractieplan valt buiten de periode van het GPP."],
    ["KIS_GPP_ONBEKEND", "Kies een globaal preventieplan van dit bedrijf."],
    ["KIS_GPP_ACTUALISEREN", "Een actualisering begint na het begin en uiterlijk het jaar na het einde van het vorige GPP."],
    ["KIS_GPP_VERVANGEN", "Dit GPP is geactualiseerd. Neem de actie op in het nieuwe GPP."],
    ["plan_een_jap_per_jaar", "Er bestaat al een jaaractieplan voor dit jaar."],
    ["KIS_VASTGESTELD_TOEKOMST", "De datum van vaststelling ligt in de toekomst."],
    ["planopname_een_actief", "Deze actie staat al in dit plan."],
    ["koppeling_een_actief", "Deze koppeling bestaat al."],
  ];
  for (const [sleutel, boodschap] of regels) if (t.includes(sleutel)) throw new KisFout(boodschap);
  const m = /KIS_ACTIE_WISSEN: ([^\n]+)/.exec(t);
  if (m) throw new KisFout(m[1].trim());
  return vertaalDatabankfout(e);
}

/* ------------------------------------------------------------------ */
/* Lezen                                                               */
/* ------------------------------------------------------------------ */

/** Mijn persoons-id's in dit bedrijf (personen gekoppeld aan mijn account). */
async function mijnPersonen(tx: Tx, ctx: BedrijfsContext): Promise<string[]> {
  const r = await tx.select({ id: persoon.id }).from(persoon)
    .where(and(eq(persoon.bedrijfId, ctx.bedrijf.id), eq(persoon.gebruikerId, ctx.gebruiker.id)));
  return r.map((x) => x.id);
}

/** Naam van de verantwoordelijke als persoon, afdeling/vestiging of externe organisatie (een functie: zie verrijk). */
const verantwoordelijkeNaam = sql<string | null>`coalesce(
  (select p.voornaam || ' ' || p.achternaam from persoon p where p.id = ${actie.verantwoordelijkeId}),
  (select e.naam from organisatie_eenheid e where e.id = ${actie.verantwoordelijkeEenheidId}),
  (select x.naam from externe_organisatie x where x.id = ${actie.verantwoordelijkeExternId}))`;
const domeinNaam = sql<string | null>`(select d.naam from actie_domein d where d.bedrijf_id = ${actie.bedrijfId} and d.code = ${actie.domein})`;
const eenheidNaam = sql<string | null>`(select e.naam from organisatie_eenheid e where e.id = ${actie.eenheidId})`;
/** Actieve plannen van een actie, als "GPP 2026–2030, JAP 2026". */
const plannenVan = sql<string | null>`(select string_agg(case when p.soort = 'jap' or p.beginjaar = p.eindjaar
    then upper(p.soort) || ' ' || p.beginjaar else upper(p.soort) || ' ' || p.beginjaar || '–' || p.eindjaar end, ', '
    order by p.soort desc, p.beginjaar)
  from planopname o join plan p on p.id = o.plan_id
  where o.actie_id = "actie"."id" and o.verwijderd_op is null)`;

const lijstVelden = {
  id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer, titel: actie.titel, status: actie.status,
  voortgang: actie.voortgang, deadline: actie.deadline, eersteDeadline: actie.eersteDeadline, prioriteit: actie.prioriteit,
  verantwoordelijkeId: actie.verantwoordelijkeId, verantwoordelijkeFunctie: actie.verantwoordelijkeFunctie,
  verantwoordelijkeEenheidId: actie.verantwoordelijkeEenheidId, verantwoordelijkeExternId: actie.verantwoordelijkeExternId,
  verantwoordelijke: verantwoordelijkeNaam, domein: domeinNaam, geplandJaar: actie.geplandJaar, geplandJaarManueel: actie.geplandJaarManueel,
  codexBoek: actie.codexBoek,
  eenheid: eenheidNaam, uitgevoerdOp: actie.uitgevoerdOp, plannen: plannenVan, vervolgNodig: actie.vervolgNodig,
  vervolgacties: sql<number>`(select count(*)::int from koppeling k where k.bedrijf_id = "actie"."bedrijf_id" and k.ontkoppeld_op is null
    and k.bron_type = 'actie' and k.bron_id = "actie"."id"::text and k.doel_type = 'actie')`,
};

export type ActieRij = Awaited<ReturnType<typeof lijstActies>>[number];

function verrijk<T extends Verantwoordelijke & { jaar: number; volgnummer: number; status: string; deadline: string | null;
  eersteDeadline: string | null; geplandJaar: number | null; vervolgNodig: boolean; vervolgacties: number; verantwoordelijke: string | null }>(r: T, vandaag: string) {
  return { ...r, verantwoordelijke: r.verantwoordelijke ?? functieNaam(r.verantwoordelijkeFunctie), nummer: actieNummer(r), onvolledig: planningOnvolledig(r), verstreken: deadlineVerstreken(r, vandaag),
    achterstallig: achterstallig(r, vandaag), effectiviteit: effectiviteit(r, r.vervolgacties) };
}

export interface ActieFilter {
  zoek?: string;
  /** "lopend" (standaard: open + in uitvoering), "alle" of een status. */
  status?: string;
  verantwoordelijkeId?: string;
  /** Keuzelijstwaarde p:/f:/e:/x: (alle soorten verantwoordelijke). */
  verantwoordelijke?: string;
  codexBoek?: string;
  planId?: string;
  /** "te_plannen", "verstreken", "achterstallig", "niet_ingepland", "vervolg_nodig", "doeltreffend". */
  bijzonder?: string;
  domein?: string;
  eenheidId?: string;
  prioriteit?: string;
  limiet?: number;
}

function filterVoorwaarden(ctx: BedrijfsContext, f: ActieFilter): (SQL | undefined)[] {
  const v: (SQL | undefined)[] = [eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp)];
  const status = f.status || "lopend";
  if (status === "lopend") v.push(inArray(actie.status, ["open", "in_uitvoering"]));
  else if (isActieStatus(status)) v.push(eq(actie.status, status));
  const zoek = (f.zoek ?? "").trim().slice(0, 100);
  if (zoek) {
    const n = leesActieNummer(zoek);
    v.push(n ? and(eq(actie.jaar, n.jaar), eq(actie.volgnummer, n.volgnummer))
      : or(ilike(actie.titel, `%${zoek.replace(/[\\%_]/g, (c) => `\\${c}`)}%`), ilike(actie.omschrijving, `%${zoek.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)));
  }
  if (f.verantwoordelijkeId && UUID.test(f.verantwoordelijkeId)) v.push(eq(actie.verantwoordelijkeId, f.verantwoordelijkeId));
  if (f.verantwoordelijke) {
    try {
      const w = leesVerantwoordelijke(f.verantwoordelijke);
      if (w.verantwoordelijkeId) v.push(eq(actie.verantwoordelijkeId, w.verantwoordelijkeId));
      else if (w.verantwoordelijkeFunctie) v.push(eq(actie.verantwoordelijkeFunctie, w.verantwoordelijkeFunctie));
      else if (w.verantwoordelijkeEenheidId) v.push(eq(actie.verantwoordelijkeEenheidId, w.verantwoordelijkeEenheidId));
      else if (w.verantwoordelijkeExternId) v.push(eq(actie.verantwoordelijkeExternId, w.verantwoordelijkeExternId));
    } catch { /* onbekende filterwaarde: negeren */ }
  }
  if (f.codexBoek && CODEX_BOEKEN.some((b) => b.code === f.codexBoek)) v.push(eq(actie.codexBoek, f.codexBoek));
  if (f.eenheidId && UUID.test(f.eenheidId)) v.push(eq(actie.eenheidId, f.eenheidId));
  if (f.domein && /^[a-z0-9_]{1,40}$/.test(f.domein)) v.push(eq(actie.domein, f.domein));
  if (f.prioriteit && ["hoog", "middel", "laag"].includes(f.prioriteit)) v.push(eq(actie.prioriteit, f.prioriteit));
  if (f.planId && UUID.test(f.planId)) {
    v.push(sql`exists (select 1 from planopname o where o.actie_id = "actie"."id" and o.plan_id = ${f.planId}::uuid and o.verwijderd_op is null)`);
  }
  if (f.bijzonder === "te_plannen") {
    v.push(inArray(actie.status, ["open", "in_uitvoering"]), sql`(num_nonnulls(${actie.verantwoordelijkeId}, ${actie.verantwoordelijkeFunctie},
      ${actie.verantwoordelijkeEenheidId}, ${actie.verantwoordelijkeExternId}) = 0 or (${actie.deadline} is null and ${actie.geplandJaar} is null))`);
  } else if (f.bijzonder === "verstreken") {
    v.push(inArray(actie.status, ["open", "in_uitvoering"]), sql`${actie.deadline} < kis_vandaag()`);
  } else if (f.bijzonder === "achterstallig") {
    v.push(inArray(actie.status, ["open", "in_uitvoering"]), sql`(least(${actie.eersteDeadline}, ${actie.deadline}) < kis_vandaag()
      or ${actie.geplandJaar} < extract(year from kis_vandaag())::int)`);
  } else if (f.bijzonder === "vervolg_nodig" || f.bijzonder === "doeltreffend") {
    const vervolg = sql`(${actie.vervolgNodig} or exists (select 1 from koppeling k where k.bedrijf_id = "actie"."bedrijf_id" and k.ontkoppeld_op is null
      and k.bron_type = 'actie' and k.bron_id = "actie"."id"::text and k.doel_type = 'actie'))`;
    v.push(eq(actie.status, "uitgevoerd"), f.bijzonder === "vervolg_nodig" ? vervolg : sql`not ${vervolg}`);
  } else if (f.bijzonder === "niet_ingepland") {
    v.push(sql`not exists (select 1 from planopname o where o.actie_id = "actie"."id" and o.verwijderd_op is null)`);
  }
  return v;
}

/** Actielijst met filters (module zien). Volgorde: deadline (zonder deadline achteraan), dan nummer. */
export async function lijstActies(ctx: BedrijfsContext, f: ActieFilter = {}) {
  vereisRecht(ctx, "acties.lezen");
  const vandaag = vandaagInBelgie();
  const rijen = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select(lijstVelden).from(actie)
      .where(and(...filterVoorwaarden(ctx, f)))
      .orderBy(sql`${actie.deadline} asc nulls last`, asc(actie.jaar), asc(actie.volgnummer))
      .limit(Math.min(f.limiet ?? 500, 1000)));
  return rijen.map((r) => verrijk(r, vandaag));
}

/**
 * Mijn taken: acties waarvoor ik (via mijn persoon in het bedrijfsprofiel)
 * verantwoordelijk ben. Standaard de lopende; met afgerond ook de rest.
 */
export async function mijnTaken(ctx: BedrijfsContext, opties: { afgerond?: boolean } = {}) {
  vereisRecht(ctx, "taken.eigen");
  const vandaag = vandaagInBelgie();
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const ik = await mijnPersonen(tx, ctx);
    if (ik.length === 0) return { gekoppeld: false, taken: [] };
    const rijen = await tx.select(lijstVelden).from(actie)
      .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp), inArray(actie.verantwoordelijkeId, ik),
        opties.afgerond ? undefined : inArray(actie.status, ["open", "in_uitvoering"])))
      .orderBy(sql`${actie.deadline} asc nulls last`, asc(actie.jaar), asc(actie.volgnummer))
      .limit(500);
    return { gekoppeld: true, taken: rijen.map((r) => verrijk(r, vandaag)) };
  });
}

/** Aantal lopende taken (voor het beginscherm). */
export async function aantalOpenTaken(ctx: BedrijfsContext): Promise<{ open: number; verstreken: number }> {
  const { taken } = await mijnTaken(ctx);
  return { open: taken.length, verstreken: taken.filter((t) => t.verstreken).length };
}

/** Lees een actie met slot, of fout. Zichtbaar: module zien, of verantwoordelijke zelf. */
async function leesActie(tx: Tx, ctx: BedrijfsContext, id: string, opties: { vergrendel?: boolean } = {}) {
  if (!UUID.test(id)) return undefined;
  const q = tx.select().from(actie).where(and(eq(actie.id, id), eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp)));
  const [a] = await (opties.vergrendel ? q.for("update") : q);
  if (!a) return undefined;
  const ikVerantwoordelijk = !!a.verantwoordelijkeId && (await mijnPersonen(tx, ctx)).includes(a.verantwoordelijkeId);
  if (!magActiesLezen(ctx) && !ikVerantwoordelijk) return undefined;
  return { ...a, ikVerantwoordelijk };
}

/**
 * Eén actie met alles wat het detailscherm toont: plannen, bronnen,
 * koppelingen, bijlagen en historiek. Null als ze niet bestaat of als de
 * gebruiker ze niet mag zien (we verklappen niet welk van beide).
 */
export async function haalActie(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "taken.eigen");
  const vandaag = vandaagInBelgie();
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id);
    if (!a) return null;
    const [namen] = await tx.select({
      verantwoordelijke: sql<string | null>`coalesce(${verantwoordelijkeNaam}, null)`, domein: domeinNaam, eenheid: eenheidNaam,
      aangemaaktDoorNaam: sql<string>`(select u.name from auth_user u where u.id = ${actie.aangemaaktDoor})`,
      gewijzigdDoorNaam: sql<string>`(select u.name from auth_user u where u.id = ${actie.gewijzigdDoor})`,
    }).from(actie).where(eq(actie.id, a.id));
    const plannen = await tx.select({
      opnameId: planopname.id, planId: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar,
      titel: plan.titel, opgenomenOp: planopname.opgenomenOp,
    }).from(planopname).innerJoin(plan, eq(plan.id, planopname.planId))
      .where(and(eq(planopname.bedrijfId, ctx.bedrijf.id), eq(planopname.actieId, a.id), isNull(planopname.verwijderdOp)))
      .orderBy(desc(plan.soort), asc(plan.beginjaar));
    const vertrouwelijkMag = heeftRecht(ctx, "vertrouwelijk.lezen");
    const bronnenRuw = await tx.select({
      id: actieBron.id, koppelingId: actieBron.koppelingId, bronType: actieBron.bronType, bronId: actieBron.bronId,
      nummer: actieBron.bronNummer, titel: actieBron.bronTitel, tekst: actieBron.bronTekst, auteur: actieBron.bronAuteur,
      geregistreerdOp: actieBron.bronGeregistreerdOp, vertrouwelijk: actieBron.vertrouwelijk, vastgelegdOp: actieBron.vastgelegdOp,
      ontkoppeldOp: koppeling.ontkoppeldOp,
    }).from(actieBron).innerJoin(koppeling, eq(koppeling.id, actieBron.koppelingId))
      .where(and(eq(actieBron.bedrijfId, ctx.bedrijf.id), eq(actieBron.actieId, a.id)))
      .orderBy(asc(actieBron.vastgelegdOp));
    const bronnen = [];
    for (const b of bronnenRuw) {
      const toon = !b.vertrouwelijk || vertrouwelijkMag;
      // Link naar het logboekitem enkel als de gebruiker het item vandaag nog mag zien.
      const zichtbaarItem = b.bronType === "logboekitem" && !!(await leesItem(tx, ctx, b.bronId));
      bronnen.push({ ...b, titel: toon ? b.titel : "(vertrouwelijk)", tekst: toon ? b.tekst : null, auteur: toon ? b.auteur : null, link: zichtbaarItem });
    }
    const bijlagen = await tx.select({
      gebruikId: bestandGebruik.id, bestandId: bestand.id, naam: bestand.naam, grootte: bestand.grootte, sinds: bestandGebruik.sinds,
    }).from(bestandGebruik)
      .innerJoin(bestand, and(eq(bestand.id, bestandGebruik.bestandId), eq(bestand.bedrijfId, bestandGebruik.bedrijfId)))
      .where(and(eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), eq(bestandGebruik.eigenaarType, EIGENAAR_ACTIE),
        eq(bestandGebruik.eigenaarId, a.id), isNull(bestandGebruik.beeindigdOp)))
      .orderBy(asc(bestandGebruik.sinds));
    const historiek = await tx.select({
      id: actieGebeurtenis.id, soort: actieGebeurtenis.soort, tijdstip: actieGebeurtenis.tijdstip, doorNaam: user.name,
      toelichting: actieGebeurtenis.toelichting, gegevens: actieGebeurtenis.gegevens,
    }).from(actieGebeurtenis).leftJoin(user, eq(user.id, actieGebeurtenis.door))
      .where(and(eq(actieGebeurtenis.bedrijfId, ctx.bedrijf.id), eq(actieGebeurtenis.actieId, a.id)))
      .orderBy(desc(actieGebeurtenis.tijdstip), desc(actieGebeurtenis.id));
    // Namen voor personen en eenheden in de historiek (ids worden bewaard, namen kunnen wijzigen).
    const ids = new Set<string>();
    for (const h of historiek) {
      for (const w of ((h.gegevens as { wijzigingen?: { veld: string; oud?: unknown; nieuw?: unknown }[] }).wijzigingen ?? [])) {
        if (["verantwoordelijke_id", "eenheid_id", "verantwoordelijke_eenheid_id", "verantwoordelijke_extern_id"].includes(w.veld)) {
          for (const x of [w.oud, w.nieuw]) if (typeof x === "string") ids.add(x);
        }
      }
    }
    const idNamen: Record<string, string> = {};
    if (ids.size) {
      for (const p of await tx.select({ id: persoon.id, n: sql<string>`${persoon.voornaam} || ' ' || ${persoon.achternaam}` }).from(persoon)
        .where(and(eq(persoon.bedrijfId, ctx.bedrijf.id), inArray(persoon.id, [...ids])))) idNamen[p.id] = p.n;
      for (const e of await tx.select({ id: organisatieEenheid.id, n: organisatieEenheid.naam }).from(organisatieEenheid)
        .where(and(eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id), inArray(organisatieEenheid.id, [...ids])))) idNamen[e.id] = e.n;
      for (const x of await tx.select({ id: externeOrganisatie.id, n: externeOrganisatie.naam }).from(externeOrganisatie)
        .where(and(eq(externeOrganisatie.bedrijfId, ctx.bedrijf.id), inArray(externeOrganisatie.id, [...ids])))) idNamen[x.id] = x.n;
    }
    // Vervolgacties (deze actie → nieuwe actie) en "vervolg op" (andere actie → deze).
    const vervolg = await tx.select({ koppelingId: koppeling.id, bronId: koppeling.bronId, doelId: koppeling.doelId }).from(koppeling)
      .where(and(eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp), eq(koppeling.bronType, KOPPEL_ACTIE), eq(koppeling.doelType, KOPPEL_ACTIE),
        or(eq(koppeling.bronId, a.id), eq(koppeling.doelId, a.id))));
    const andereIds = vervolg.map((k) => (k.bronId === a.id ? k.doelId : k.bronId)).filter((x) => UUID.test(x));
    const andere = andereIds.length ? await tx.select({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer, titel: actie.titel, status: actie.status })
      .from(actie).where(and(eq(actie.bedrijfId, ctx.bedrijf.id), inArray(actie.id, andereIds), isNull(actie.verwijderdOp))) : [];
    const kort = (id: string) => { const x = andere.find((y) => y.id === id); return x ? { ...x, nummer: actieNummer(x) } : null; };
    const vervolgacties = vervolg.filter((k) => k.bronId === a.id).map((k) => kort(k.doelId)).filter((x) => x !== null);
    const vervolgVan = vervolg.filter((k) => k.doelId === a.id).map((k) => kort(k.bronId)).filter((x) => x !== null);
    const [evaluator] = a.geevalueerdDoor ? await tx.select({ naam: user.name }).from(user).where(eq(user.id, a.geevalueerdDoor)) : [];
    const beheren = magActiesBeheren(ctx);
    const magWissen = beheren && a.aangemaaktDoor === ctx.gebruiker.id
      && Date.now() - a.aangemaaktOp.getTime() < 24 * 3600 * 1000 && plannen.length === 0 && bronnenRuw.length === 0 && vervolg.length === 0;
    return {
      ...a, ...namen, verantwoordelijke: namen.verantwoordelijke ?? functieNaam(a.verantwoordelijkeFunctie), nummer: actieNummer(a), onvolledig: planningOnvolledig(a), verstreken: deadlineVerstreken(a, vandaag),
      achterstallig: achterstallig(a, vandaag),
      plannen: plannen.map((p) => ({ ...p, naam: planNaam(p) })), bronnen, bijlagen, historiek, idNamen,
      vervolgacties, vervolgVan, geevalueerdDoorNaam: evaluator?.naam ?? null, effectiviteit: effectiviteit(a, vervolgacties.length),
      magBeheren: beheren, magOpvolgen: beheren || (a.ikVerantwoordelijk && a.status !== "geschrapt"), magWissen,
      magLezen: magActiesLezen(ctx),
    };
  });
}

/** Keuzelijsten voor de formulieren: actieve personen, eenheden, domeinen en plannen. */
export async function actieKeuzes(ctx: BedrijfsContext) {
  // Ook voor wie vanuit een audit acties maakt zonder recht op GPP en JAP (BESLIST Rob, audit antwoord 9).
  if (!heeftRecht(ctx, "audit.beheren")) vereisRecht(ctx, "acties.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const personen = await tx.select({ id: persoon.id, voornaam: persoon.voornaam, achternaam: persoon.achternaam, functie: persoon.functie,
      actief: sql<boolean>`${persoon.inactiefOp} is null`, heeftAccount: sql<boolean>`${persoon.gebruikerId} is not null` })
      .from(persoon).where(eq(persoon.bedrijfId, ctx.bedrijf.id)).orderBy(asc(persoon.achternaam), asc(persoon.voornaam));
    const eenheden = await tx.select({ id: organisatieEenheid.id, naam: organisatieEenheid.naam, soort: organisatieEenheid.soort,
      actief: sql<boolean>`${organisatieEenheid.opgehevenOp} is null` })
      .from(organisatieEenheid).where(eq(organisatieEenheid.bedrijfId, ctx.bedrijf.id)).orderBy(asc(organisatieEenheid.soort), asc(organisatieEenheid.naam));
    const domeinen = await tx.select({ code: actieDomein.code, naam: actieDomein.naam, actief: actieDomein.actief })
      .from(actieDomein).where(eq(actieDomein.bedrijfId, ctx.bedrijf.id)).orderBy(asc(actieDomein.volgorde), asc(actieDomein.naam));
    const plannen = await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar, titel: plan.titel })
      .from(plan).where(eq(plan.bedrijfId, ctx.bedrijf.id)).orderBy(desc(plan.beginjaar), desc(plan.soort));
    const externen = await tx.select({ id: externeOrganisatie.id, naam: externeOrganisatie.naam,
      actief: sql<boolean>`(${externeOrganisatie.tot} is null or ${externeOrganisatie.tot} >= kis_vandaag())` })
      .from(externeOrganisatie).where(eq(externeOrganisatie.bedrijfId, ctx.bedrijf.id)).orderBy(asc(externeOrganisatie.naam));
    return { personen, eenheden, domeinen, externen, functies: VERANTWOORDELIJKE_FUNCTIES,
      plannen: plannen.map((p) => ({ ...p, naam: planNaam(p) })) };
  });
}

/** Acties waarvoor een persoon verantwoordelijk is (persoonsfiche). */
export async function actiesVanPersoon(ctx: BedrijfsContext, persoonId: string) {
  if (!magActiesLezen(ctx) || !UUID.test(persoonId)) return [];
  return lijstActies(ctx, { verantwoordelijkeId: persoonId, status: "alle", limiet: 200 });
}

/**
 * Acties gekoppeld aan een logboekitem (actief), met hun actuele gegevens.
 * Zonder recht op acties enkel nummer en status.
 */
export async function actiesVanLogboekitem(ctx: BedrijfsContext, logboekitemId: string) {
  vereisRecht(ctx, "logboek.invoeren");
  if (!UUID.test(logboekitemId)) return [];
  const vandaag = vandaagInBelgie();
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await leesItem(tx, ctx, logboekitemId, { metVerwijderd: true });
    if (!item) return [];
    const rijen = await tx.select({ ...lijstVelden, koppelingId: koppeling.id }).from(koppeling)
      .innerJoin(actie, and(eq(sql`${actie.id}::text`, koppeling.doelId), eq(actie.bedrijfId, koppeling.bedrijfId)))
      .where(and(eq(koppeling.bedrijfId, ctx.bedrijf.id), eq(koppeling.bronType, "logboekitem"), eq(koppeling.bronId, item.id),
        eq(koppeling.doelType, KOPPEL_ACTIE), isNull(koppeling.ontkoppeldOp), isNull(actie.verwijderdOp)))
      .orderBy(asc(koppeling.gekoppeldOp));
    const volledig = magActiesLezen(ctx);
    return rijen.map((r) => {
      const v = verrijk(r, vandaag);
      return volledig ? { ...v, beperkt: false } : { ...v, titel: "", verantwoordelijke: null, deadline: null, plannen: null, beperkt: true };
    });
  });
}

/** Nummers van acties (voor de historiek van een logboekitem). */
export async function actieNummers(ctx: BedrijfsContext, ids: string[]): Promise<Record<string, string>> {
  const geldig = ids.filter((x) => UUID.test(x));
  if (geldig.length === 0) return {};
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.select({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer }).from(actie)
      .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), inArray(actie.id, geldig)));
    return Object.fromEntries(r.map((a) => [a.id, actieNummer(a)]));
  });
}

/* ------------------------------------------------------------------ */
/* Wijzigen                                                            */
/* ------------------------------------------------------------------ */

async function zetToelichting(tx: Tx, t: string) {
  await tx.execute(sql`select set_config('kis.toelichting', ${t}, true)`);
}

async function voegToeAanPlannen(tx: Tx, ctx: BedrijfsContext, actieId: string, planIds: string[]) {
  for (const planId of [...new Set(planIds)]) {
    if (!UUID.test(planId)) throw new KisFout("Onbekend plan.");
    const [p] = await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar }).from(plan)
      .where(and(eq(plan.id, planId), eq(plan.bedrijfId, ctx.bedrijf.id)));
    if (!p) throw new KisFout("Onbekend plan.");
    await tx.insert(planopname).values({ bedrijfId: ctx.bedrijf.id, planId, actieId, opgenomenDoor: ctx.gebruiker.id });
    if (p.soort === "jap") await zetGeplandJaarVoorJap(tx, ctx, actieId, p.beginjaar);
  }
}

/**
 * Opgenomen in het JAP van jaar J: het gepland jaar wordt J als het nog leeg
 * was of later lag (een bewuste keuze, dus manueel). Een vroeger gepland jaar
 * blijft staan als spoor van het doorschuiven (en maakt de actie achterstallig).
 */
export async function zetGeplandJaarVoorJap(tx: Tx, ctx: BedrijfsContext, actieId: string, jaar: number) {
  await tx.update(actie).set({ geplandJaar: jaar, geplandJaarManueel: true, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
    .where(and(eq(actie.id, actieId), eq(actie.bedrijfId, ctx.bedrijf.id),
      or(isNull(actie.geplandJaar), sql`${actie.geplandJaar} > ${jaar}`)));
}

/**
 * Basisjaar voor het gepland jaar volgens prioriteit: het startjaar van het
 * lopende GPP (niet vervangen, omvat dit jaar), anders het huidige jaar.
 */
export async function geplandJaarBasis(tx: Tx, ctx: BedrijfsContext): Promise<number> {
  const jaar = Number(vandaagInBelgie().slice(0, 4));
  const [g] = await tx.select({ beginjaar: plan.beginjaar }).from(plan)
    .where(and(eq(plan.bedrijfId, ctx.bedrijf.id), eq(plan.soort, "gpp"), sql`${plan.beginjaar} <= ${jaar}`, sql`${plan.eindjaar} >= ${jaar}`,
      sql`not exists (select 1 from plan o where o.vorig_gpp_id = "plan"."id")`))
    .orderBy(desc(plan.beginjaar)).limit(1);
  return g?.beginjaar ?? jaar;
}

/**
 * Vul het automatische gepland jaar in (geen manuele keuze): volgens
 * prioriteit, anders leeg. Komt de nieuwe actie meteen in een JAP, dan geldt
 * dat jaar (als het vroeger ligt), zodat de historiek niet meteen een wijziging toont.
 */
async function metGeplandJaar(tx: Tx, ctx: BedrijfsContext, g: GecontroleerdeActie, planIds: string[] = []): Promise<GecontroleerdeActie> {
  const r = g.geplandJaarManueel ? g : { ...g, geplandJaar: standaardGeplandJaar(g.prioriteit, await geplandJaarBasis(tx, ctx)) };
  const ids = planIds.filter((x) => UUID.test(x));
  if (!ids.length) return r;
  const [j] = await tx.select({ jaar: sql<number | null>`min(${plan.beginjaar})` }).from(plan)
    .where(and(eq(plan.bedrijfId, ctx.bedrijf.id), eq(plan.soort, "jap"), inArray(plan.id, ids)));
  return j?.jaar != null && (r.geplandJaar === null || r.geplandJaar > j.jaar) ? { ...r, geplandJaar: j.jaar, geplandJaarManueel: true } : r;
}

/** Nieuwe actie (module bewerken), eventueel meteen in een of meer plannen. */
export async function maakActie(ctx: BedrijfsContext, invoer: ActieInvoer, opties: { planIds?: string[] } = {}) {
  vereisRecht(ctx, "acties.beheren");
  const g = controleerActie(invoer);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.insert(actie).values({
      bedrijfId: ctx.bedrijf.id, ...(await metGeplandJaar(tx, ctx, g, opties.planIds ?? [])), jaar: 0, volgnummer: 0, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer });
    await voegToeAanPlannen(tx, ctx, r.id, opties.planIds ?? []);
    return { id: r.id, nummer: actieNummer(r) };
  }).catch(vertaalActiefout);
}

/** Planningsgegevens en inhoud wijzigen (module bewerken). */
export async function wijzigActie(ctx: BedrijfsContext, id: string, invoer: ActieInvoer) {
  vereisRecht(ctx, "acties.beheren");
  const g = controleerActie(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    // Automatisch jaar: enkel herberekenen als de prioriteit wijzigt of er nog geen jaar is.
    const auto = !g.geplandJaarManueel && a.geplandJaar !== null && !a.geplandJaarManueel && a.prioriteit === g.prioriteit
      ? { ...g, geplandJaar: a.geplandJaar } : await metGeplandJaar(tx, ctx, g);
    await tx.update(actie).set({ ...auto, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/**
 * Enkel planningsvelden wijzigen vanuit een plan (GPP/JAP): verantwoordelijke,
 * deadline en voortgang. Dezelfde actie, dus overal tegelijk zichtbaar.
 */
export async function werkPlanningBij(ctx: BedrijfsContext, id: string,
  invoer: { verantwoordelijkeId?: string; verantwoordelijke?: string; deadline: string; voortgang: string }) {
  vereisRecht(ctx, "acties.beheren");
  const verantw: Verantwoordelijke = leesVerantwoordelijke(invoer.verantwoordelijke ?? invoer.verantwoordelijkeId);
  const deadline = leesDatum(invoer.deadline, "Deadline");
  const voortgang = controleerVoortgang(invoer.voortgang);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    if (a.status === "uitgevoerd" && voortgang < 100) throw new KisFout(`${actieNummer(a)} is uitgevoerd. Heropen de actie om de voortgang te verlagen.`);
    await tx.update(actie).set({
      ...verantw, deadline, voortgang,
      status: a.status === "open" && voortgang > 0 ? "in_uitvoering" : a.status,
      gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id,
    }).where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/**
 * Opvolging: status (Open, In uitvoering, Uitgevoerd), voortgang en een
 * notitie. Voor wie de module mag bewerken én voor de verantwoordelijke zelf
 * (Mijn taken). Uitgevoerd zet de voortgang op 100 en vraagt een datum (standaard vandaag).
 */
export async function volgActieOp(ctx: BedrijfsContext, id: string, invoer: { status: string; voortgang?: string | number; uitgevoerdOp?: string; notitie?: string }) {
  vereisRecht(ctx, "taken.eigen");
  if (!isActieStatus(invoer.status) || !OPVOLG_STATUSSEN.includes(invoer.status)) throw new KisFout("Kies Open, In uitvoering of Uitgevoerd.");
  const status: ActieStatus = invoer.status;
  const notitie = controleerNotitie(invoer.notitie);
  let voortgang = controleerVoortgang(invoer.voortgang ?? 0);
  let uitgevoerdOp: string | null = null;
  if (status === "uitgevoerd") {
    voortgang = 100;
    uitgevoerdOp = leesDatum(invoer.uitgevoerdOp, "Uitgevoerd op") ?? vandaagInBelgie();
  } else if (voortgang === 100) {
    throw new KisFout("Voortgang 100 %: kies dan de status Uitgevoerd.");
  }
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    const beheren = magActiesBeheren(ctx);
    if (!beheren && !a.ikVerantwoordelijk) throw new GeenToegang("Enkel de verantwoordelijke of wie acties mag bewerken, kan deze actie opvolgen.");
    if (a.status === "geschrapt" && !beheren) throw new GeenToegang("Deze actie is geschrapt.");
    await zetToelichting(tx, notitie);
    await tx.update(actie).set({
      status, voortgang, uitgevoerdOp, geschraptReden: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id,
    }).where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/** Schrappen met reden (module bewerken). Plannen en koppelingen blijven; heropenen kan via de opvolging. */
export async function schrapActie(ctx: BedrijfsContext, id: string, reden: string) {
  vereisRecht(ctx, "acties.beheren");
  const r = controleerReden(reden);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    if (a.status === "geschrapt") throw new KisFout("Deze actie is al geschrapt.");
    await tx.update(actie).set({ status: "geschrapt", geschraptReden: r, uitgevoerdOp: null, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/** Vergissing wissen: enkel de maker, binnen 24 uur, zonder plan of koppeling (de databank controleert). */
export async function wisActie(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "acties.beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    await tx.update(actie).set({ verwijderdOp: new Date() }).where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

export async function neemOpInPlan(ctx: BedrijfsContext, actieId: string, planId: string) {
  vereisRecht(ctx, "acties.beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, actieId, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    await voegToeAanPlannen(tx, ctx, a.id, [planId]);
  }).catch(vertaalActiefout);
}

export async function haalUitPlan(ctx: BedrijfsContext, actieId: string, planId: string) {
  vereisRecht(ctx, "acties.beheren");
  if (!UUID.test(actieId) || !UUID.test(planId)) throw new KisFout("Onbekend plan.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(planopname).set({ verwijderdOp: new Date() })
      .where(and(eq(planopname.bedrijfId, ctx.bedrijf.id), eq(planopname.actieId, actieId), eq(planopname.planId, planId), isNull(planopname.verwijderdOp)))
      .returning({ id: planopname.id });
    if (r.length === 0) throw new KisFout("Deze actie staat niet (meer) in dit plan.");
  }).catch(vertaalActiefout);
}

/* ---------------- Bijlagen ---------------- */

async function actieVoorBijlage(tx: Tx, ctx: BedrijfsContext, id: string) {
  const a = await leesActie(tx, ctx, id, { vergrendel: true });
  if (!a) throw new KisFout("Onbekende actie.");
  if (!magActiesBeheren(ctx) && !a.ikVerantwoordelijk) throw new GeenToegang("Je mag bij deze actie geen bijlagen toevoegen.");
  return a;
}

export async function voegActieBijlagenToe(ctx: BedrijfsContext, id: string, bijlagen: NieuwBestand[]) {
  vereisRecht(ctx, "taken.eigen");
  if (bijlagen.length === 0) throw new KisFout("Kies minstens één bestand.");
  if (bijlagen.length > MAX_BIJLAGEN) throw new KisFout(`Maximaal ${MAX_BIJLAGEN} bijlagen per keer.`);
  if (bijlagen.reduce((s, b) => s + b.inhoud.byteLength, 0) > MAX_BIJLAGEN_SAMEN) throw new KisFout("De bijlagen zijn samen te groot.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) => actieVoorBijlage(tx, ctx, id));
  await metNieuweBestanden(ctx, bijlagen, async (tx, ids) => {
    const a = await actieVoorBijlage(tx, ctx, id);
    for (const b of ids) await registreerGebruikInTx(tx, ctx, b, EIGENAAR_ACTIE, a.id);
  }).catch(vertaalActiefout);
}

export async function verwijderActieBijlage(ctx: BedrijfsContext, id: string, gebruikId: string) {
  vereisRecht(ctx, "acties.beheren");
  if (!UUID.test(gebruikId)) throw new KisFout("Onbekende bijlage.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await actieVoorBijlage(tx, ctx, id);
    const r = await tx.update(bestandGebruik).set({ beeindigdOp: new Date(), beeindigdDoor: ctx.gebruiker.id })
      .where(and(eq(bestandGebruik.id, gebruikId), eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), eq(bestandGebruik.eigenaarType, EIGENAAR_ACTIE),
        eq(bestandGebruik.eigenaarId, a.id), isNull(bestandGebruik.beeindigdOp)))
      .returning({ id: bestandGebruik.id });
    if (r.length === 0) throw new KisFout("Onbekende bijlage.");
  });
}

/* ------------------------------------------------------------------ */
/* Van logboek naar actie                                              */
/* ------------------------------------------------------------------ */

function vereisLogboekNaarActie(ctx: BedrijfsContext) {
  if (!heeftRecht(ctx, "logboek.verwerken") || !magActiesBeheren(ctx)) {
    throw new GeenToegang("Hiervoor moet je het logboek en de acties mogen bewerken.");
  }
}

/** Koppeling logboekitem → actie + vaste bronvermelding (+ eventueel de bijlagen van het item, niet gekopieerd). */
async function koppelEnVermeld(tx: Tx, ctx: BedrijfsContext, item: typeof logboekitem.$inferSelect, actieId: string, bijlagenMee: boolean) {
  const [k] = await tx.insert(koppeling).values({
    bedrijfId: ctx.bedrijf.id, bronType: "logboekitem", bronId: item.id, doelType: KOPPEL_ACTIE, doelId: actieId, gekoppeldDoor: ctx.gebruiker.id,
  }).onConflictDoNothing().returning({ id: koppeling.id });
  if (!k) throw new KisFout("Dit logboekitem is al aan deze actie gekoppeld.");
  const [auteur] = await tx.select({ naam: user.name }).from(user).where(eq(user.id, item.aangemaaktDoor));
  await tx.insert(actieBron).values({
    bedrijfId: ctx.bedrijf.id, actieId, koppelingId: k.id, bronType: "logboekitem", bronId: item.id,
    bronNummer: logboekNummer(item), bronTitel: item.titel, bronTekst: item.tekst, bronAuteur: auteur?.naam ?? null,
    bronGeregistreerdOp: item.aangemaaktOp, vertrouwelijk: item.vertrouwelijk,
  });
  // Bijlagen van een vertrouwelijk item gaan nooit mee: wie de actie ziet, mag ze niet noodzakelijk zien.
  if (bijlagenMee && !item.vertrouwelijk) {
    const lijst = await tx.select({ bestandId: bestandGebruik.bestandId }).from(bestandGebruik)
      .where(and(eq(bestandGebruik.bedrijfId, ctx.bedrijf.id), eq(bestandGebruik.eigenaarType, "logboekitem"),
        eq(bestandGebruik.eigenaarId, item.id), isNull(bestandGebruik.beeindigdOp)));
    // Rechtstreeks: de gebruiker mag het item (en dus zijn bijlagen) zien; registreerGebruikInTx laat enkel eigen bestanden toe.
    for (const b of lijst) {
      await tx.insert(bestandGebruik).values({
        bedrijfId: ctx.bedrijf.id, bestandId: b.bestandId, eigenaarType: EIGENAAR_ACTIE, eigenaarId: actieId, toegevoegdDoor: ctx.gebruiker.id,
      }).onConflictDoNothing();
    }
  }
}

async function logboekitemVoorActie(tx: Tx, ctx: BedrijfsContext, logboekitemId: string) {
  const item = await leesItem(tx, ctx, logboekitemId, { vergrendel: true });
  if (!item) throw new KisFout("Onbekend logboekitem.");
  if (item.verwijderdOp) throw new KisFout("Dit logboekitem is verwijderd.");
  return item;
}

/**
 * Nieuwe actie vanuit een logboekitem. Titel en omschrijving komen van het
 * scherm (voorgesteld uit het item, aanpasbaar). Planningsgegevens zijn niet
 * verplicht; het actiescherm begeleidt daarna. Een gearchiveerd item komt
 * door de nieuwe koppeling automatisch terug uit het archief (stap 4).
 */
export async function maakActieUitLogboek(ctx: BedrijfsContext, logboekitemId: string, invoer: ActieInvoer, opties: { bijlagenMee?: boolean; planIds?: string[] } = {}) {
  vereisLogboekNaarActie(ctx);
  const g = controleerActie(invoer);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await logboekitemVoorActie(tx, ctx, logboekitemId);
    await zetToelichting(tx, `Aangemaakt vanuit ${logboekNummer(item)}`);
    const [r] = await tx.insert(actie).values({
      bedrijfId: ctx.bedrijf.id, ...(await metGeplandJaar(tx, ctx, g, opties.planIds ?? [])), jaar: 0, volgnummer: 0, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer });
    await zetToelichting(tx, "");
    await koppelEnVermeld(tx, ctx, item, r.id, opties.bijlagenMee ?? true);
    await voegToeAanPlannen(tx, ctx, r.id, opties.planIds ?? []);
    return { id: r.id, nummer: actieNummer(r) };
  }).catch(vertaalActiefout);
}

/** Logboekitem koppelen aan een bestaande actie (op id of nummer ACT-jjjj-nnnn). */
export async function koppelLogboekAanActie(ctx: BedrijfsContext, logboekitemId: string, actieIdOfNummer: string, opties: { bijlagenMee?: boolean } = {}) {
  vereisLogboekNaarActie(ctx);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const item = await logboekitemVoorActie(tx, ctx, logboekitemId);
    const n = leesActieNummer(actieIdOfNummer);
    const voorwaarde = n ? and(eq(actie.jaar, n.jaar), eq(actie.volgnummer, n.volgnummer))
      : UUID.test(actieIdOfNummer.trim()) ? eq(actie.id, actieIdOfNummer.trim()) : undefined;
    if (!voorwaarde) throw new KisFout("Geef een actienummer zoals ACT-2026-0001.");
    const [a] = await tx.select({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer }).from(actie)
      .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp), voorwaarde));
    if (!a) throw new KisFout("Geen actie gevonden met dit nummer.");
    await koppelEnVermeld(tx, ctx, item, a.id, opties.bijlagenMee ?? true);
    return { id: a.id, nummer: actieNummer(a) };
  }).catch(vertaalActiefout);
}

/** Koppeling logboekitem → actie beëindigen. De bronvermelding op de actie blijft (historiek). */
export async function ontkoppelLogboekVanActie(ctx: BedrijfsContext, koppelingId: string) {
  vereisLogboekNaarActie(ctx);
  if (!UUID.test(koppelingId)) throw new KisFout("Onbekende koppeling.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(koppeling).set({ ontkoppeldOp: new Date(), ontkoppeldDoor: ctx.gebruiker.id })
      .where(and(eq(koppeling.id, koppelingId), eq(koppeling.bedrijfId, ctx.bedrijf.id), eq(koppeling.bronType, "logboekitem"),
        eq(koppeling.doelType, KOPPEL_ACTIE), isNull(koppeling.ontkoppeldOp)))
      .returning({ id: koppeling.id });
    if (r.length === 0) throw new KisFout("Onbekende koppeling.");
  });
}

/* ------------------------------------------------------------------ */
/* Hulp voor andere hoofdstukken (interne audit)                       */
/* ------------------------------------------------------------------ */

/**
 * Nieuwe actie binnen een lopende transactie, zonder rechtencontrole: de
 * oproeper (bv. de interne audit) controleert zijn eigen recht. Zelfde regels
 * voor gepland jaar en plannen als maakActie.
 */
export async function maakActieInTx(tx: Tx, ctx: BedrijfsContext, invoer: ActieInvoer, opties: { planIds?: string[]; toelichting?: string } = {}) {
  const g = controleerActie(invoer);
  if (opties.toelichting) await zetToelichting(tx, opties.toelichting);
  const [r] = await tx.insert(actie).values({
    bedrijfId: ctx.bedrijf.id, ...(await metGeplandJaar(tx, ctx, g, opties.planIds ?? [])), jaar: 0, volgnummer: 0, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
  }).returning({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer });
  if (opties.toelichting) await zetToelichting(tx, "");
  await voegToeAanPlannen(tx, ctx, r.id, opties.planIds ?? []);
  return { id: r.id, nummer: actieNummer(r) };
}

/** Een niet-gewiste actie op id of nummer (ACT-jaar-volgnummer), of fout. */
export async function vindActieInTx(tx: Tx, ctx: BedrijfsContext, idOfNummer: string) {
  const n = leesActieNummer(idOfNummer);
  const voorwaarde = n ? and(eq(actie.jaar, n.jaar), eq(actie.volgnummer, n.volgnummer))
    : UUID.test(idOfNummer.trim()) ? eq(actie.id, idOfNummer.trim()) : undefined;
  if (!voorwaarde) throw new KisFout("Kies een actie of geef een actienummer zoals ACT-2026-0001.");
  const [a] = await tx.select({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer, status: actie.status }).from(actie)
    .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp), voorwaarde));
  if (!a) throw new KisFout("Geen actie gevonden met dit nummer.");
  return { ...a, nummer: actieNummer(a) };
}

/** Acties op id, met dezelfde afgeleide gegevens als de actielijst. Zonder rechtencontrole (oproeper controleert). */
export async function actiesOpIdsInTx(tx: Tx, ctx: BedrijfsContext, ids: string[]) {
  const geldig = [...new Set(ids.filter((x) => UUID.test(x)))];
  if (geldig.length === 0) return [];
  const vandaag = vandaagInBelgie();
  const rijen = await tx.select(lijstVelden).from(actie)
    .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp), inArray(actie.id, geldig)))
    .orderBy(asc(actie.jaar), asc(actie.volgnummer));
  return rijen.map((r) => verrijk(r, vandaag));
}

/** Lopende acties (nummer en titel) om te koppelen, zonder rechtencontrole. */
export async function lopendeActiesInTx(tx: Tx, ctx: BedrijfsContext) {
  const r = await tx.select({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer, titel: actie.titel }).from(actie)
    .where(and(eq(actie.bedrijfId, ctx.bedrijf.id), isNull(actie.verwijderdOp), inArray(actie.status, ["open", "in_uitvoering"])))
    .orderBy(desc(actie.jaar), desc(actie.volgnummer)).limit(1000);
  return r.map((a) => ({ ...a, nummer: actieNummer(a) }));
}

/* ------------------------------------------------------------------ */
/* Evaluatie en vervolg (antwoord Rob op vraag 7, 14/12/2026)          */
/* ------------------------------------------------------------------ */

/**
 * Evaluatie van een uitgevoerde actie (module bewerken): vrije tekst en of
 * er een vervolg nodig is. Zonder vervolg telt de actie als doeltreffend,
 * maar enkel AFGELEID (zie effectiviteit in actie-regels.ts).
 */
export async function evalueerActie(ctx: BedrijfsContext, id: string, invoer: { evaluatie?: string; vervolgNodig: boolean }) {
  vereisRecht(ctx, "acties.beheren");
  const tekst = (invoer.evaluatie ?? "").replace(/\r\n/g, "\n").trim();
  if (tekst.length > MAX_EVALUATIE) throw new KisFout(`De evaluatie is te lang (maximaal ${MAX_EVALUATIE} tekens).`);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    if (a.status !== "uitgevoerd") throw new KisFout("Evalueren kan pas wanneer de actie uitgevoerd is.");
    const nu = new Date();
    await tx.update(actie).set({ evaluatie: tekst || null, vervolgNodig: invoer.vervolgNodig, geevalueerdOp: nu, geevalueerdDoor: ctx.gebruiker.id,
      gewijzigdOp: nu, gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/**
 * Vervolgactie: een nieuwe actie, gekoppeld aan de oorspronkelijke (koppeling
 * actie → actie), eventueel meteen in een plan (bv. het JAP van volgend jaar).
 * Bij een uitgevoerde oorspronkelijke actie wordt "vervolg nodig" aangevinkt.
 */
export async function maakVervolgactie(ctx: BedrijfsContext, id: string, invoer: ActieInvoer, opties: { planIds?: string[] } = {}) {
  vereisRecht(ctx, "acties.beheren");
  const g = controleerActie(invoer);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, id, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    await zetToelichting(tx, `Vervolg op ${actieNummer(a)}`);
    const [r] = await tx.insert(actie).values({
      bedrijfId: ctx.bedrijf.id, ...(await metGeplandJaar(tx, ctx, g, opties.planIds ?? [])), jaar: 0, volgnummer: 0, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: actie.id, jaar: actie.jaar, volgnummer: actie.volgnummer });
    await zetToelichting(tx, "");
    await tx.insert(koppeling).values({
      bedrijfId: ctx.bedrijf.id, bronType: KOPPEL_ACTIE, bronId: a.id, doelType: KOPPEL_ACTIE, doelId: r.id, gekoppeldDoor: ctx.gebruiker.id,
    });
    if (a.status === "uitgevoerd" && !a.vervolgNodig) {
      await tx.update(actie).set({ vervolgNodig: true, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
        .where(and(eq(actie.id, a.id), eq(actie.bedrijfId, ctx.bedrijf.id)));
    }
    await voegToeAanPlannen(tx, ctx, r.id, opties.planIds ?? []);
    return { id: r.id, nummer: actieNummer(r) };
  }).catch(vertaalActiefout);
}

/* ------------------------------------------------------------------ */
/* Intern beschikbaar document (BESLIST Rob, 16/12/2026)               */
/* ------------------------------------------------------------------ */

export const KOPPEL_DOCUMENT = "document";

/**
 * Documenten uit de bibliotheek die bij een actie horen (koppeling actie →
 * document). Titel en link enkel voor wie het document mag zien; anders
 * enkel dat er een document gekoppeld is.
 */
export async function documentenVanActie(ctx: BedrijfsContext, actieId: string) {
  vereisRecht(ctx, "taken.eigen");
  if (!UUID.test(actieId)) return [];
  const rijen = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    if (!(await leesActie(tx, ctx, actieId))) return [];
    return tx.select({ koppelingId: koppeling.id, documentId: koppeling.doelId, gekoppeldOp: koppeling.gekoppeldOp }).from(koppeling)
      .where(and(eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp), eq(koppeling.bronType, KOPPEL_ACTIE),
        eq(koppeling.bronId, actieId), eq(koppeling.doelType, KOPPEL_DOCUMENT)))
      .orderBy(asc(koppeling.gekoppeldOp));
  });
  if (!rijen.length) return [];
  const zichtbaar = heeftRecht(ctx, "bibliotheek.lezen")
    ? new Map((await lijstDocumenten(ctx, { weergave: "alles", limiet: 500 })).map((d) => [d.id, d]))
    : new Map<string, Awaited<ReturnType<typeof lijstDocumenten>>[number]>();
  return rijen.map((r) => {
    const d = zichtbaar.get(r.documentId);
    return { koppelingId: r.koppelingId, documentId: r.documentId, zichtbaar: !!d, nummer: d?.nummer ?? null, titel: d?.titel ?? null,
      geldendeVersie: d ? !!d.geldendeVersie : false };
  });
}

/** Een document uit de bibliotheek aan een actie koppelen (acties beheren en het document mogen zien). */
export async function koppelDocumentAanActie(ctx: BedrijfsContext, actieId: string, documentId: string) {
  vereisRecht(ctx, "acties.beheren");
  vereisRecht(ctx, "bibliotheek.lezen");
  if (!UUID.test(documentId)) throw new KisFout("Kies een document.");
  const docs = await lijstDocumenten(ctx, { weergave: "alles", limiet: 500 });
  if (!docs.some((d) => d.id === documentId)) throw new KisFout("Onbekend document.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesActie(tx, ctx, actieId, { vergrendel: true });
    if (!a) throw new KisFout("Onbekende actie.");
    await tx.insert(koppeling).values({ bedrijfId: ctx.bedrijf.id, bronType: KOPPEL_ACTIE, bronId: a.id, doelType: KOPPEL_DOCUMENT,
      doelId: documentId, gekoppeldDoor: ctx.gebruiker.id }).onConflictDoNothing();
  }).catch(vertaalActiefout);
}

export async function ontkoppelDocumentVanActie(ctx: BedrijfsContext, koppelingId: string) {
  vereisRecht(ctx, "acties.beheren");
  if (!UUID.test(koppelingId)) throw new KisFout("Onbekende koppeling.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(koppeling).set({ ontkoppeldOp: new Date(), ontkoppeldDoor: ctx.gebruiker.id })
      .where(and(eq(koppeling.id, koppelingId), eq(koppeling.bedrijfId, ctx.bedrijf.id), eq(koppeling.bronType, KOPPEL_ACTIE),
        eq(koppeling.doelType, KOPPEL_DOCUMENT), isNull(koppeling.ontkoppeldOp)))
      .returning({ id: koppeling.id });
    if (r.length === 0) throw new KisFout("Onbekende koppeling.");
  });
}
