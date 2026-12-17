/**
 * Interne audit: compliance audit (BESLIST Rob, 16/12/2026).
 *
 * - Bekijken: module "Interne audit" op zien (audit.lezen).
 * - Voorbereiden, openen, beoordelen, afsluiten, heropenen en acties maken of
 *   koppelen vanuit de audit: module op bewerken (audit.beheren), ook zonder
 *   bewerkrecht op Acties, GPP en JAP (antwoord 9).
 * - Eigen eisen: enkel admin (audit.instellingen).
 * - Een NOK wordt een actie uit hoofdstuk Acties, GPP en JAP (dezelfde actie,
 *   geen kopie), met een vaste herkomstvermelding. Via prioriteit en gepland
 *   jaar komt ze vanzelf in het voorstel van GPP en JAP.
 *
 * De databank bewaakt de cyclus en de regels (migratie 0026).
 */
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import {
  actieBron, audit, auditAfsluiting, auditEigenEis, auditGebeurtenis, auditVraag, checklijstVersie, document, koppeling, logboekitem, plan, user,
} from "@/db/schema";
import { heeftRecht } from "./rechten";
import { GeenToegang, KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import { vertaalDatabankfout } from "./bestanden";
import { actiesOpIdsInTx, lopendeActiesInTx, maakActieInTx, neemOpInPlan, vindActieInTx, vertaalActiefout } from "./acties";
import { type ActieInvoer, leesDatum, planNaam, vandaagInBelgie } from "./actie-regels";
import { documentNummer } from "./document-regels";
import { documentZichtbaar, lijstDocumenten } from "./documenten";
import { leesItem } from "./logboek";
import { logboekNummer } from "./logboek-regels";
import {
  afsluitBlokkades, auditNummer, auditSoortNaam, BOEK_CODES, controleerAuditGegevens, controleerBeoordeling, controleerEis, controleerReden,
  controleerVermelding, isBeschikbareSoort, RESULTAAT_NAMEN, telPerBoek, type AuditGegevensInvoer, type AuditStatus, type EisInvoer, type Resultaat,
} from "./audit-regels";

export const KOPPEL_VRAAG = "audit_vraag";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function magAuditLezen(ctx: BedrijfsContext) { return heeftRecht(ctx, "audit.lezen"); }
export function magAuditBeheren(ctx: BedrijfsContext) { return heeftRecht(ctx, "audit.beheren"); }

export function vertaalAuditfout(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  const regels: [string, string][] = [
    ["audit_een_concept", "Er bestaat al een concept voor de volgende audit."],
    ["audit_een_geopend", "Er is al een geopende audit. Sluit die eerst af."],
    ["koppeling_een_actief", "Deze koppeling bestaat al."],
    ["KIS_GEEN_CHECKLIJST", "Er is nog geen gepubliceerde checklijst. Contacteer de KIS-beheerder."],
  ];
  for (const [sleutel, boodschap] of regels) if (t.includes(sleutel)) throw new KisFout(boodschap);
  const m = /(KIS_(?:AUDIT|VRAAG|AFSLUITEN)_[A-Z_]+): ([^\n]+)/.exec(t);
  if (m) throw new KisFout(m[2].trim().replace(/^./, (c) => c.toUpperCase()));
  return vertaalActiefout(e);
}

/* ------------------------------------------------------------------ */
/* Lezen                                                               */
/* ------------------------------------------------------------------ */

const telVeld = (r: string) => sql<number>`(select count(*)::int from audit_vraag q where q.audit_id = "audit"."id" and not q.vervallen and q.resultaat = ${r})`;

/** Audits van één soort: lopende (concept, geopend) eerst, dan afgesloten, nieuwste eerst. */
export async function lijstAudits(ctx: BedrijfsContext, soort = "compliance") {
  vereisRecht(ctx, "audit.lezen");
  const rijen = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: audit.id, jaar: audit.jaar, volgnummer: audit.volgnummer, titel: audit.titel, status: audit.status,
      geopendOp: audit.geopendOp, afgeslotenOp: audit.afgeslotenOp, vorigeAuditId: audit.vorigeAuditId,
      ok: telVeld("ok"), nok: telVeld("nok"), nvt: telVeld("nvt"),
      open: sql<number>`(select count(*)::int from audit_vraag q where q.audit_id = "audit"."id" and not q.vervallen and q.resultaat is null)`,
      versies: sql<number>`(select count(*)::int from audit_afsluiting f where f.audit_id = "audit"."id")`,
    }).from(audit).where(and(eq(audit.bedrijfId, ctx.bedrijf.id), eq(audit.soort, soort)))
      .orderBy(sql`case ${audit.status} when 'geopend' then 0 when 'concept' then 1 else 2 end`, desc(audit.jaar), desc(audit.volgnummer)));
  return rijen.map((r) => ({ ...r, nummer: auditNummer(r), percentage: r.ok + r.nok ? Math.round((r.ok / (r.ok + r.nok)) * 100) : null }));
}

async function leesAudit(tx: Tx, ctx: BedrijfsContext, id: string, vergrendel = false) {
  if (!UUID.test(id)) return undefined;
  const q = tx.select().from(audit).where(and(eq(audit.id, id), eq(audit.bedrijfId, ctx.bedrijf.id)));
  const [a] = await (vergrendel ? q.for("update") : q);
  return a;
}

async function leesVraag(tx: Tx, ctx: BedrijfsContext, vraagId: string) {
  if (!UUID.test(vraagId)) throw new KisFout("Onbekende eis.");
  const [v] = await tx.select({ vraag: auditVraag, audit }).from(auditVraag)
    .innerJoin(audit, and(eq(audit.id, auditVraag.auditId), eq(audit.bedrijfId, auditVraag.bedrijfId)))
    .where(and(eq(auditVraag.id, vraagId), eq(auditVraag.bedrijfId, ctx.bedrijf.id)));
  if (!v) throw new KisFout("Onbekende eis.");
  return v;
}

export interface VraagKoppelingen {
  acties: Awaited<ReturnType<typeof actiesOpIdsInTx>>;
  actieKoppelingen: Record<string, string>;
  documenten: { koppelingId: string; id: string; nummer: string; titel: string; zichtbaar: boolean }[];
  logboek: { koppelingId: string; id: string; nummer: string; titel: string; zichtbaar: boolean }[];
}

/** Koppelingen van een lijst eisen: acties, documenten en logboekitems (met zichtbaarheid). */
async function koppelingenVan(tx: Tx, ctx: BedrijfsContext, vraagIds: string[]): Promise<Map<string, VraagKoppelingen>> {
  const uit = new Map<string, VraagKoppelingen>();
  for (const id of vraagIds) uit.set(id, { acties: [], actieKoppelingen: {}, documenten: [], logboek: [] });
  if (vraagIds.length === 0) return uit;
  const ks = await tx.select().from(koppeling).where(and(eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp),
    or(and(eq(koppeling.bronType, KOPPEL_VRAAG), inArray(koppeling.bronId, vraagIds)),
      and(eq(koppeling.doelType, KOPPEL_VRAAG), inArray(koppeling.doelId, vraagIds)))))
    .orderBy(asc(koppeling.gekoppeldOp));
  const acties = await actiesOpIdsInTx(tx, ctx, ks.filter((k) => k.doelType === "actie").map((k) => k.doelId));
  const docIds = ks.filter((k) => k.doelType === "document").map((k) => k.doelId).filter((x) => UUID.test(x));
  const docs = docIds.length ? await tx.select({ id: document.id, jaar: document.jaar, volgnummer: document.volgnummer, titel: document.titel })
    .from(document).where(and(eq(document.bedrijfId, ctx.bedrijf.id), inArray(document.id, docIds))) : [];
  // Zelfde regel als de bibliotheek: wie het document daar niet ziet, ziet enkel dat er een document gekoppeld is.
  const zichtbareDocs = new Set(docIds.length && heeftRecht(ctx, "bibliotheek.lezen")
    ? (await tx.select({ id: document.id }).from(document)
      .where(and(eq(document.bedrijfId, ctx.bedrijf.id), inArray(document.id, docIds), documentZichtbaar(ctx)))).map((d) => d.id)
    : []);
  for (const k of ks) {
    if (k.bronType === KOPPEL_VRAAG && k.doelType === "actie") {
      const a = acties.find((x) => x.id === k.doelId);
      const v = uit.get(k.bronId);
      if (a && v) { v.acties.push(a); v.actieKoppelingen[a.id] = k.id; }
    } else if (k.bronType === KOPPEL_VRAAG && k.doelType === "document") {
      const d = docs.find((x) => x.id === k.doelId);
      const zichtbaar = !!d && zichtbareDocs.has(d.id);
      uit.get(k.bronId)?.documenten.push({ koppelingId: k.id, id: k.doelId, nummer: d ? documentNummer(d) : "", titel: zichtbaar && d ? d.titel : "Gekoppeld document", zichtbaar });
    } else if (k.bronType === "logboekitem" && k.doelType === KOPPEL_VRAAG) {
      const item = await leesItem(tx, ctx, k.bronId);
      uit.get(k.doelId)?.logboek.push({ koppelingId: k.id, id: k.bronId, nummer: item ? logboekNummer(item) : "", titel: item ? item.titel : "Gekoppeld logboekitem", zichtbaar: !!item });
    }
  }
  return uit;
}

/**
 * Eén audit met alles wat het scherm toont: eisen met beoordeling en
 * koppelingen, wat er sinds de vorige audit gebeurde, telling per boek,
 * afsluitingen en historiek. Null als ze niet bestaat in dit bedrijf.
 */
export async function haalAudit(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "audit.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, id);
    if (!a) return null;
    const naam = async (uid: string | null) => uid ? (await tx.select({ n: user.name }).from(user).where(eq(user.id, uid)))[0]?.n ?? "" : "";
    const [versie] = a.checklijstVersieId
      ? await tx.select({ versie: checklijstVersie.versie, titel: checklijstVersie.titel }).from(checklijstVersie).where(eq(checklijstVersie.id, a.checklijstVersieId))
      : [];
    const planIds = [a.gppId, a.japId].filter((x): x is string => !!x);
    const plannen = planIds.length ? await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar })
      .from(plan).where(and(eq(plan.bedrijfId, ctx.bedrijf.id), inArray(plan.id, planIds))) : [];
    const planKort = (pid: string | null) => { const p = plannen.find((x) => x.id === pid); return p ? { id: p.id, naam: planNaam(p) } : null; };
    const [vorige] = a.vorigeAuditId ? await tx.select({ id: audit.id, jaar: audit.jaar, volgnummer: audit.volgnummer, afgeslotenOp: audit.afgeslotenOp })
      .from(audit).where(and(eq(audit.id, a.vorigeAuditId), eq(audit.bedrijfId, ctx.bedrijf.id))) : [];
    const [opvolger] = await tx.select({ id: audit.id, jaar: audit.jaar, volgnummer: audit.volgnummer, status: audit.status })
      .from(audit).where(and(eq(audit.vorigeAuditId, a.id), eq(audit.bedrijfId, ctx.bedrijf.id)));

    const vragen = await tx.select().from(auditVraag).where(and(eq(auditVraag.bedrijfId, ctx.bedrijf.id), eq(auditVraag.auditId, a.id)))
      .orderBy(asc(auditVraag.volgorde), asc(auditVraag.aangemaaktOp));
    const k = await koppelingenVan(tx, ctx, vragen.map((v) => v.id));
    // Wat er sindsdien gebeurde: acties van dezelfde eis in de vorige audit (actuele stand).
    const vorigeIds = vragen.map((v) => v.vorigeVraagId).filter((x): x is string => !!x);
    const kv = await koppelingenVan(tx, ctx, vorigeIds);
    const beoordelaars = new Map<string, string>();
    for (const uid of new Set(vragen.map((v) => v.beoordeeldDoor).filter((x): x is string => !!x))) beoordelaars.set(uid, await naam(uid));

    const vragenUit = vragen.map((v) => {
      const eigen = k.get(v.id)!;
      const vorigeActies = v.vorigeVraagId ? (kv.get(v.vorigeVraagId)?.acties ?? []).filter((x) => !eigen.acties.some((y) => y.id === x.id)) : [];
      return {
        ...v, ...eigen, vorigeActies, beoordeeldDoorNaam: v.beoordeeldDoor ? beoordelaars.get(v.beoordeeldDoor) ?? "" : "",
        label: v.verwijzing ? `${v.verwijzing} · ${v.categorie}` : v.categorie,
      };
    });
    const blokkades = afsluitBlokkades(vragenUit.map((v) => ({
      id: v.id, resultaat: v.resultaat, vervallen: v.vervallen, label: v.label,
      acties: v.acties.filter((x) => x.status !== "geschrapt").length,
    })));
    // Alle acties van deze audit (uniek), voor het blok GPP en JAP.
    const alleActies = [...new Map(vragenUit.flatMap((v) => v.acties).map((x) => [x.id, x])).values()];

    const afsluitingen = await tx.select({
      versie: auditAfsluiting.versie, afgeslotenOp: auditAfsluiting.afgeslotenOp, vermelding: auditAfsluiting.vermelding,
      geregistreerdOp: auditAfsluiting.geregistreerdOp, door: user.name,
    }).from(auditAfsluiting).leftJoin(user, eq(user.id, auditAfsluiting.geregistreerdDoor))
      .where(and(eq(auditAfsluiting.bedrijfId, ctx.bedrijf.id), eq(auditAfsluiting.auditId, a.id))).orderBy(desc(auditAfsluiting.versie));
    const historiek = await tx.select({
      id: auditGebeurtenis.id, soort: auditGebeurtenis.soort, tijdstip: auditGebeurtenis.tijdstip, door: user.name,
      toelichting: auditGebeurtenis.toelichting, gegevens: auditGebeurtenis.gegevens,
    }).from(auditGebeurtenis).leftJoin(user, eq(user.id, auditGebeurtenis.door))
      .where(and(eq(auditGebeurtenis.bedrijfId, ctx.bedrijf.id), eq(auditGebeurtenis.auditId, a.id)))
      .orderBy(desc(auditGebeurtenis.id)).limit(200);

    const beheren = magAuditBeheren(ctx);
    const status = a.status as AuditStatus;
    return {
      ...a, status, nummer: auditNummer(a), soortNaam: auditSoortNaam(a.soort),
      geopendDoorNaam: await naam(a.geopendDoor), afgeslotenDoorNaam: await naam(a.afgeslotenDoor),
      checklijst: versie ?? null, gpp: planKort(a.gppId), jap: planKort(a.japId),
      vorige: vorige ? { ...vorige, nummer: auditNummer(vorige) } : null,
      opvolger: opvolger ? { ...opvolger, nummer: auditNummer(opvolger) } : null,
      vragen: vragenUit, telling: telPerBoek(vragenUit), blokkades, alleActies, afsluitingen, historiek,
      magBeheren: beheren,
      magBeoordelen: beheren && status === "geopend",
      magVoorbereiden: beheren && status !== "afgesloten",
      magHeropenen: beheren && status === "afgesloten" && (!opvolger || opvolger.status === "concept"),
      magPlannen: heeftRecht(ctx, "acties.beheren"),
      magDocumenten: heeftRecht(ctx, "bibliotheek.lezen"),
      magLogboek: heeftRecht(ctx, "logboek.verwerken"),
      magActiesOpenen: heeftRecht(ctx, "acties.lezen"),
    };
  });
}

export type AuditDetail = NonNullable<Awaited<ReturnType<typeof haalAudit>>>;

/** Vaste momentopname van een afsluiting (versie). */
export async function haalAfsluiting(ctx: BedrijfsContext, auditId: string, versie: number) {
  vereisRecht(ctx, "audit.lezen");
  if (!UUID.test(auditId) || !Number.isInteger(versie) || versie < 1) return null;
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.select({
      versie: auditAfsluiting.versie, afgeslotenOp: auditAfsluiting.afgeslotenOp, vermelding: auditAfsluiting.vermelding,
      momentopname: auditAfsluiting.momentopname, geregistreerdOp: auditAfsluiting.geregistreerdOp, door: user.name,
    }).from(auditAfsluiting).leftJoin(user, eq(user.id, auditAfsluiting.geregistreerdDoor))
      .where(and(eq(auditAfsluiting.bedrijfId, ctx.bedrijf.id), eq(auditAfsluiting.auditId, auditId), eq(auditAfsluiting.versie, versie)));
    return r ?? null;
  });
}

/** Keuzelijsten voor het auditscherm: plannen, lopende acties, documenten. */
export async function auditKeuzes(ctx: BedrijfsContext) {
  vereisRecht(ctx, "audit.beheren");
  const docs = heeftRecht(ctx, "bibliotheek.lezen") ? await lijstDocumenten(ctx, { weergave: "alles", limiet: 500 }) : [];
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const plannen = await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar, vorigGppId: plan.vorigGppId })
      .from(plan).where(eq(plan.bedrijfId, ctx.bedrijf.id)).orderBy(desc(plan.beginjaar), desc(plan.soort));
    const lopend = await lopendeActiesInTx(tx, ctx);
    return {
      plannen: plannen.map((p) => ({ ...p, naam: planNaam(p) })),
      lopendeActies: lopend,
      documenten: docs.map((d) => ({ id: d.id, nummer: d.nummer, titel: d.titel })),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Cyclus                                                              */
/* ------------------------------------------------------------------ */

/** De eerste audit van een soort (daarna maakt afsluiten telkens zelf een nieuw concept). */
export async function startAudit(ctx: BedrijfsContext, soort: string, titel?: string) {
  vereisRecht(ctx, "audit.beheren");
  if (!isBeschikbareSoort(soort)) throw new KisFout("Deze auditsoort is nog niet beschikbaar.");
  const g = controleerAuditGegevens({ titel: titel || auditSoortNaam(soort) });
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [bestaand] = await tx.select({ id: audit.id }).from(audit)
      .where(and(eq(audit.bedrijfId, ctx.bedrijf.id), eq(audit.soort, soort), inArray(audit.status, ["concept", "geopend"])));
    if (bestaand) throw new KisFout("Er loopt al een audit (concept of geopend). Werk daarin verder.");
    const [r] = await tx.insert(audit).values({
      bedrijfId: ctx.bedrijf.id, soort, jaar: 0, volgnummer: 0, titel: g.titel, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: audit.id, jaar: audit.jaar, volgnummer: audit.volgnummer });
    return { id: r.id, nummer: auditNummer(r) };
  }).catch(vertaalAuditfout);
}

export async function wijzigAuditGegevens(ctx: BedrijfsContext, id: string, invoer: AuditGegevensInvoer) {
  vereisRecht(ctx, "audit.beheren");
  const g = controleerAuditGegevens(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, id, true);
    if (!a) throw new KisFout("Onbekende audit.");
    await tx.update(audit).set(g).where(and(eq(audit.id, a.id), eq(audit.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalAuditfout);
}

/** Concept openen: de eisen worden bijgewerkt met de nieuwste checklijst en eigen eisen; beoordelen kan vanaf nu. */
export async function openAudit(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "audit.beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, id, true);
    if (!a) throw new KisFout("Onbekende audit.");
    if (a.status !== "concept") throw new KisFout("Enkel een concept kan geopend worden.");
    await tx.update(audit).set({ status: "geopend" }).where(and(eq(audit.id, a.id), eq(audit.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalAuditfout);
}

/** Afsluiten met datum (niet in de toekomst) en vermelding. De databank controleert, bevriest en maakt het volgende concept. */
export async function sluitAuditAf(ctx: BedrijfsContext, id: string, invoer: { afgeslotenOp?: string; vermelding?: string }) {
  vereisRecht(ctx, "audit.beheren");
  const datum = leesDatum(invoer.afgeslotenOp, "Datum van afsluiting") ?? vandaagInBelgie();
  const vermelding = controleerVermelding(invoer.vermelding);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, id, true);
    if (!a) throw new KisFout("Onbekende audit.");
    const [r] = await tx.insert(auditAfsluiting).values({
      bedrijfId: ctx.bedrijf.id, auditId: a.id, versie: 0, afgeslotenOp: datum, vermelding, momentopname: {}, geregistreerdDoor: ctx.gebruiker.id,
    }).returning({ versie: auditAfsluiting.versie });
    const [opvolger] = await tx.select({ id: audit.id }).from(audit).where(and(eq(audit.vorigeAuditId, a.id), eq(audit.bedrijfId, ctx.bedrijf.id)));
    return { versie: r.versie, opvolgerId: opvolger?.id ?? null };
  }).catch(vertaalAuditfout);
}

/** Heropenen met reden (BESLIST Rob). Opnieuw afsluiten geeft een nieuwe versie met een nieuwe datum. */
export async function heropenAudit(ctx: BedrijfsContext, id: string, reden: string) {
  vereisRecht(ctx, "audit.beheren");
  const r = controleerReden(reden);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, id, true);
    if (!a) throw new KisFout("Onbekende audit.");
    await tx.execute(sql`select set_config('kis.toelichting', ${r}, true)`);
    await tx.update(audit).set({ status: "geopend" }).where(and(eq(audit.id, a.id), eq(audit.bedrijfId, ctx.bedrijf.id)));
    await tx.execute(sql`select set_config('kis.toelichting', '', true)`);
  }).catch(vertaalAuditfout);
}

/* ------------------------------------------------------------------ */
/* Beoordelen                                                          */
/* ------------------------------------------------------------------ */

export async function beoordeelEis(ctx: BedrijfsContext, vraagId: string, invoer: { resultaat?: string; vaststelling?: string }) {
  vereisRecht(ctx, "audit.beheren");
  const b = controleerBeoordeling(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const { vraag } = await leesVraag(tx, ctx, vraagId);
    await tx.update(auditVraag).set(b).where(and(eq(auditVraag.id, vraag.id), eq(auditVraag.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalAuditfout);
}

/**
 * Vorig resultaat bevestigen (BESLIST Rob, antwoord 5): voor één eis, een boek
 * of alle eisen die nog niet beoordeeld zijn en een vorig resultaat hebben.
 * Een bewuste handeling, dus met naam en tijdstip in de historiek.
 */
export async function bevestigVorigResultaat(ctx: BedrijfsContext, auditId: string, opties: { vraagId?: string; boek?: string } = {}) {
  vereisRecht(ctx, "audit.beheren");
  if (opties.vraagId && !UUID.test(opties.vraagId)) throw new KisFout("Onbekende eis.");
  if (opties.boek && !BOEK_CODES.includes(opties.boek as (typeof BOEK_CODES)[number])) throw new KisFout("Onbekend boek.");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, auditId, true);
    if (!a) throw new KisFout("Onbekende audit.");
    if (a.status !== "geopend") throw new KisFout("Beoordelen kan enkel in een geopende audit.");
    const r = await tx.update(auditVraag).set({ resultaat: sql`${auditVraag.vorigResultaat}`, vaststelling: sql`${auditVraag.vorigeVaststelling}` })
      .where(and(eq(auditVraag.bedrijfId, ctx.bedrijf.id), eq(auditVraag.auditId, a.id), isNull(auditVraag.resultaat),
        sql`${auditVraag.vorigResultaat} is not null`, eq(auditVraag.vervallen, false),
        opties.vraagId ? eq(auditVraag.id, opties.vraagId) : undefined, opties.boek ? eq(auditVraag.boek, opties.boek) : undefined))
      .returning({ id: auditVraag.id });
    return r.length;
  }).catch(vertaalAuditfout);
}

/** Vaststelling buiten de checklijst (enkel in een geopende audit). */
export async function voegVrijeVaststellingToe(ctx: BedrijfsContext, auditId: string, invoer: EisInvoer & { resultaat?: string; vaststelling?: string }) {
  vereisRecht(ctx, "audit.beheren");
  const e = controleerEis(invoer);
  const b = controleerBeoordeling(invoer);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const a = await leesAudit(tx, ctx, auditId, true);
    if (!a) throw new KisFout("Onbekende audit.");
    const volgorde = (BOEK_CODES.indexOf(e.boek as (typeof BOEK_CODES)[number]) + 1) * 100 + 90;
    const [r] = await tx.insert(auditVraag).values({
      bedrijfId: ctx.bedrijf.id, auditId: a.id, herkomst: "vrij", sleutel: "V:nieuw", ...e, ...b, volgorde,
    }).returning({ id: auditVraag.id });
    return r.id;
  }).catch(vertaalAuditfout);
}

export async function verwijderVrijeVaststelling(ctx: BedrijfsContext, vraagId: string) {
  vereisRecht(ctx, "audit.beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const { vraag } = await leesVraag(tx, ctx, vraagId);
    await tx.delete(auditVraag).where(and(eq(auditVraag.id, vraag.id), eq(auditVraag.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalAuditfout);
}

/* ------------------------------------------------------------------ */
/* Van NOK naar actie                                                  */
/* ------------------------------------------------------------------ */

async function koppelActieEnVermeld(tx: Tx, ctx: BedrijfsContext, v: Awaited<ReturnType<typeof leesVraag>>, actieId: string) {
  const [k] = await tx.insert(koppeling).values({
    bedrijfId: ctx.bedrijf.id, bronType: KOPPEL_VRAAG, bronId: v.vraag.id, doelType: "actie", doelId: actieId, gekoppeldDoor: ctx.gebruiker.id,
  }).onConflictDoNothing().returning({ id: koppeling.id });
  if (!k) throw new KisFout("Deze actie is al aan deze eis gekoppeld.");
  const [beoordelaar] = v.vraag.beoordeeldDoor ? await tx.select({ n: user.name }).from(user).where(eq(user.id, v.vraag.beoordeeldDoor)) : [];
  const resultaat = v.vraag.resultaat ? RESULTAAT_NAMEN[v.vraag.resultaat as Resultaat] : "nog niet beoordeeld";
  const tekst = [
    `${auditSoortNaam(v.audit.soort)} ${auditNummer(v.audit)}, ${v.vraag.verwijzing ? `${v.vraag.verwijzing}, ` : ""}${v.vraag.categorie}.`,
    `Eis: ${v.vraag.eis}`,
    `Resultaat: ${resultaat}.`,
    v.vraag.vaststelling ? `Vaststelling: ${v.vraag.vaststelling}` : null,
  ].filter(Boolean).join("\n");
  await tx.insert(actieBron).values({
    bedrijfId: ctx.bedrijf.id, actieId, koppelingId: k.id, bronType: KOPPEL_VRAAG, bronId: v.vraag.id,
    bronNummer: auditNummer(v.audit), bronTitel: `${v.vraag.categorie}: ${v.vraag.eis}`.slice(0, 500), bronTekst: tekst.slice(0, 20000),
    bronAuteur: beoordelaar?.n ?? null, bronGeregistreerdOp: v.vraag.beoordeeldOp ?? new Date(), vertrouwelijk: false,
  });
}

/**
 * Nieuwe actie vanuit een eis (BESLIST Rob, antwoord 9: met bewerkrecht op de
 * audit, ook zonder bewerkrecht op GPP en JAP). Meteen in een plan zetten
 * vraagt wel bewerkrecht op GPP en JAP. Het Codexboek van de eis gaat mee.
 */
export async function maakActieUitEis(ctx: BedrijfsContext, vraagId: string, invoer: ActieInvoer, opties: { planIds?: string[] } = {}) {
  vereisRecht(ctx, "audit.beheren");
  const planIds = (opties.planIds ?? []).filter(Boolean);
  if (planIds.length && !heeftRecht(ctx, "acties.beheren")) throw new GeenToegang("Acties in een plan zetten vraagt bewerkrecht op Acties, GPP en JAP.");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const v = await leesVraag(tx, ctx, vraagId);
    if (v.audit.status !== "geopend") throw new KisFout("Acties maken kan enkel in een geopende audit.");
    const r = await maakActieInTx(tx, ctx, { ...invoer, codexBoek: invoer.codexBoek || v.vraag.boek }, {
      planIds, toelichting: `Aangemaakt vanuit ${auditNummer(v.audit)} (${v.vraag.verwijzing ?? v.vraag.categorie})`,
    });
    await koppelActieEnVermeld(tx, ctx, v, r.id);
    return r;
  }).catch(vertaalAuditfout);
}

/** Bestaande actie aan een eis koppelen (bv. een lopende actie uit de vorige audit of uit het logboek). */
export async function koppelActieAanEis(ctx: BedrijfsContext, vraagId: string, actieIdOfNummer: string) {
  vereisRecht(ctx, "audit.beheren");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const v = await leesVraag(tx, ctx, vraagId);
    const a = await vindActieInTx(tx, ctx, actieIdOfNummer);
    await koppelActieEnVermeld(tx, ctx, v, a.id);
    return { id: a.id, nummer: a.nummer };
  }).catch(vertaalAuditfout);
}

/** Koppeling van een eis (actie, document of logboekitem) beëindigen. Een bronvermelding op een actie blijft. */
export async function ontkoppelVanEis(ctx: BedrijfsContext, koppelingId: string) {
  vereisRecht(ctx, "audit.beheren");
  if (!UUID.test(koppelingId)) throw new KisFout("Onbekende koppeling.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(koppeling).set({ ontkoppeldOp: new Date(), ontkoppeldDoor: ctx.gebruiker.id })
      .where(and(eq(koppeling.id, koppelingId), eq(koppeling.bedrijfId, ctx.bedrijf.id), isNull(koppeling.ontkoppeldOp),
        or(eq(koppeling.bronType, KOPPEL_VRAAG), eq(koppeling.doelType, KOPPEL_VRAAG))))
      .returning({ id: koppeling.id });
    if (r.length === 0) throw new KisFout("Onbekende koppeling.");
  }).catch(vertaalAuditfout);
}

/** Bewijs: document uit de bibliotheek ("intern beschikbaar document"). */
export async function koppelDocumentAanEis(ctx: BedrijfsContext, vraagId: string, documentId: string) {
  vereisRecht(ctx, "audit.beheren");
  vereisRecht(ctx, "bibliotheek.lezen");
  if (!UUID.test(documentId)) throw new KisFout("Kies een document.");
  const docs = await lijstDocumenten(ctx, { weergave: "alles", limiet: 500 });
  if (!docs.some((d) => d.id === documentId)) throw new KisFout("Onbekend document.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const v = await leesVraag(tx, ctx, vraagId);
    const [k] = await tx.insert(koppeling).values({ bedrijfId: ctx.bedrijf.id, bronType: KOPPEL_VRAAG, bronId: v.vraag.id, doelType: "document",
      doelId: documentId, gekoppeldDoor: ctx.gebruiker.id }).onConflictDoNothing().returning({ id: koppeling.id });
    if (!k) throw new KisFout("Dit document is al gekoppeld.");
  }).catch(vertaalAuditfout);
}

/** Info voor de beoordeling: een logboekitem (nummer LB-jaar-volgnummer) aan een eis koppelen. */
export async function koppelLogboekAanEis(ctx: BedrijfsContext, vraagId: string, nummer: string) {
  vereisRecht(ctx, "audit.beheren");
  vereisRecht(ctx, "logboek.verwerken");
  const m = /^(?:LB[-\s]?)?(\d{4})[-\s](\d{1,6})$/i.exec(nummer.trim());
  if (!m) throw new KisFout("Geef een logboeknummer zoals LB-2026-0001.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const v = await leesVraag(tx, ctx, vraagId);
    const [kandidaat] = await tx.select({ id: logboekitem.id }).from(logboekitem)
      .where(and(eq(logboekitem.bedrijfId, ctx.bedrijf.id), eq(logboekitem.jaar, Number(m[1])), eq(logboekitem.volgnummer, Number(m[2]))));
    const item = kandidaat ? await leesItem(tx, ctx, kandidaat.id) : undefined;
    if (!item) throw new KisFout("Geen logboekitem gevonden met dit nummer.");
    const [k] = await tx.insert(koppeling).values({ bedrijfId: ctx.bedrijf.id, bronType: "logboekitem", bronId: item.id, doelType: KOPPEL_VRAAG,
      doelId: v.vraag.id, gekoppeldDoor: ctx.gebruiker.id }).onConflictDoNothing().returning({ id: koppeling.id });
    if (!k) throw new KisFout("Dit logboekitem is al gekoppeld.");
  }).catch(vertaalAuditfout);
}

/** Acties van een audit in een GPP of JAP opnemen (vraagt bewerkrecht op Acties, GPP en JAP). */
export async function neemAuditActiesOpInPlan(ctx: BedrijfsContext, planId: string, actieIds: string[]) {
  vereisRecht(ctx, "acties.beheren");
  if (actieIds.length === 0) throw new KisFout("Vink minstens één actie aan.");
  let n = 0;
  for (const id of actieIds) {
    try { await neemOpInPlan(ctx, id, planId); n++; } catch (e) {
      if (!(e instanceof KisFout) || !/al in dit plan/.test(e.message)) throw e;
    }
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* Eigen eisen (admin)                                                 */
/* ------------------------------------------------------------------ */

export async function lijstEigenEisen(ctx: BedrijfsContext, soort = "compliance") {
  vereisRecht(ctx, "audit.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select().from(auditEigenEis).where(and(eq(auditEigenEis.bedrijfId, ctx.bedrijf.id), eq(auditEigenEis.soort, soort)))
      .orderBy(desc(auditEigenEis.actief), asc(auditEigenEis.boek), asc(auditEigenEis.volgorde), asc(auditEigenEis.aangemaaktOp)));
}

export async function maakEigenEis(ctx: BedrijfsContext, invoer: EisInvoer, soort = "compliance") {
  vereisRecht(ctx, "audit.instellingen");
  if (!isBeschikbareSoort(soort)) throw new KisFout("Onbekende auditsoort.");
  const e = controleerEis(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(auditEigenEis).where(eq(auditEigenEis.bedrijfId, ctx.bedrijf.id));
    await tx.insert(auditEigenEis).values({ bedrijfId: ctx.bedrijf.id, soort, ...e, volgorde: n + 1, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id });
  }).catch(vertaalDatabankfout);
}

export async function wijzigEigenEis(ctx: BedrijfsContext, id: string, invoer: EisInvoer) {
  vereisRecht(ctx, "audit.instellingen");
  if (!UUID.test(id)) throw new KisFout("Onbekende eis.");
  const e = controleerEis(invoer);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(auditEigenEis).set({ ...e, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(auditEigenEis.id, id), eq(auditEigenEis.bedrijfId, ctx.bedrijf.id))).returning({ id: auditEigenEis.id });
    if (r.length === 0) throw new KisFout("Onbekende eis.");
  }).catch(vertaalDatabankfout);
}

export async function zetEigenEisActief(ctx: BedrijfsContext, id: string, actief: boolean) {
  vereisRecht(ctx, "audit.instellingen");
  if (!UUID.test(id)) throw new KisFout("Onbekende eis.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(auditEigenEis).set({ actief, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(auditEigenEis.id, id), eq(auditEigenEis.bedrijfId, ctx.bedrijf.id))).returning({ id: auditEigenEis.id });
    if (r.length === 0) throw new KisFout("Onbekende eis.");
  }).catch(vertaalDatabankfout);
}

/** Auditnummer en id van de eis achter een bronvermelding op een actie (voor de link op het actiescherm). */
export async function auditVanEisen(ctx: BedrijfsContext, vraagIds: string[]): Promise<Record<string, string>> {
  const geldig = vraagIds.filter((x) => UUID.test(x));
  if (!geldig.length || !magAuditLezen(ctx)) return {};
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.select({ id: auditVraag.id, auditId: auditVraag.auditId }).from(auditVraag)
      .where(and(eq(auditVraag.bedrijfId, ctx.bedrijf.id), inArray(auditVraag.id, geldig)));
    return Object.fromEntries(r.map((x) => [x.id, x.auditId]));
  });
}
