/**
 * Plannen (stap 8): globaal preventieplan (GPP) en jaaractieplan (JAP).
 *
 * - Een plan verwijst naar acties (planopname); het kopieert ze niet. De
 *   actuele weergave toont dus altijd de actuele gegevens van de actie.
 * - Vaststellen legt een vaste momentopname vast (de databank maakt die zelf).
 *   Zonder vaststelling: "Concept – niet bevestigd". Na vaststelling gewijzigd
 *   (acties erbij of eraf, andere titel, verantwoordelijke, deadline of
 *   prioriteit): "Gewijzigd na vaststelling – niet bevestigd", tot een nieuwe
 *   vaststelling. Voortgang en status zijn opvolging, geen planwijziging.
 * - Wettelijke inhoud, periodiciteit en adviesprocedure legt KIS niet op
 *   (TE VALIDEREN). De vermelding bij een vaststelling is vrije tekst.
 */
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { metBedrijf, type Tx } from "@/db";
import { plan, planopname, planVaststelling, user } from "@/db/schema";
import { KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import { lijstActies, vertaalActiefout } from "./acties";
import {
  controleerPlan, leesDatum, MAX_VERMELDING, planNaam, planStatus, planVerschil, UUID,
  type Momentopname, type PlanInvoer, type PlanSoort,
} from "./actie-regels";

async function huidigeMomentopname(tx: Tx, planId: string): Promise<Momentopname> {
  const [r] = await tx.execute<{ m: Momentopname }>(sql`select kis_plan_momentopname(${planId}::uuid) as m`);
  return r.m;
}

async function laatsteVaststelling(tx: Tx, ctx: BedrijfsContext, planId: string) {
  const [v] = await tx.select().from(planVaststelling)
    .where(and(eq(planVaststelling.bedrijfId, ctx.bedrijf.id), eq(planVaststelling.planId, planId)))
    .orderBy(desc(planVaststelling.versie)).limit(1);
  return v;
}

/** Alle plannen met status (concept, vastgesteld, gewijzigd) en aantal acties. */
export async function lijstPlannen(ctx: BedrijfsContext) {
  vereisRecht(ctx, "acties.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const rijen = await tx.select({
      id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar, titel: plan.titel, gppId: plan.gppId,
      aantal: sql<number>`(select count(*)::int from planopname o join actie a on a.id = o.actie_id
        where o.plan_id = "plan"."id" and o.verwijderd_op is null and a.verwijderd_op is null)`,
      lopend: sql<number>`(select count(*)::int from planopname o join actie a on a.id = o.actie_id
        where o.plan_id = "plan"."id" and o.verwijderd_op is null and a.verwijderd_op is null and a.status in ('open', 'in_uitvoering'))`,
    }).from(plan).where(eq(plan.bedrijfId, ctx.bedrijf.id)).orderBy(desc(plan.beginjaar), desc(plan.soort));
    const uit = [];
    for (const p of rijen) {
      const v = await laatsteVaststelling(tx, ctx, p.id);
      const status = planStatus(v ? (v.momentopname as Momentopname) : null, await huidigeMomentopname(tx, p.id));
      uit.push({ ...p, naam: planNaam(p), status, vastgesteldOp: v?.vastgesteldOp ?? null, versie: v?.versie ?? 0 });
    }
    return uit;
  });
}

/** Eén plan met zijn acties (actueel), vaststellingen en verschil met de laatste vaststelling. */
export async function haalPlan(ctx: BedrijfsContext, id: string) {
  vereisRecht(ctx, "acties.lezen");
  if (!UUID.test(id)) return null;
  const p = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.select().from(plan).where(and(eq(plan.id, id), eq(plan.bedrijfId, ctx.bedrijf.id)));
    if (!r) return null;
    const vaststellingen = await tx.select({
      versie: planVaststelling.versie, vastgesteldOp: planVaststelling.vastgesteldOp, vermelding: planVaststelling.vermelding,
      geregistreerdOp: planVaststelling.geregistreerdOp, door: user.name, momentopname: planVaststelling.momentopname,
    }).from(planVaststelling).leftJoin(user, eq(user.id, planVaststelling.geregistreerdDoor))
      .where(and(eq(planVaststelling.bedrijfId, ctx.bedrijf.id), eq(planVaststelling.planId, r.id)))
      .orderBy(desc(planVaststelling.versie));
    const nu = await huidigeMomentopname(tx, r.id);
    const laatste = vaststellingen[0] ? (vaststellingen[0].momentopname as Momentopname) : null;
    const gpp = r.gppId ? (await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar })
      .from(plan).where(eq(plan.id, r.gppId)))[0] : undefined;
    const japs = r.soort === "gpp" ? await tx.select({ id: plan.id, soort: plan.soort, beginjaar: plan.beginjaar, eindjaar: plan.eindjaar })
      .from(plan).where(and(eq(plan.bedrijfId, ctx.bedrijf.id), eq(plan.gppId, r.id))).orderBy(asc(plan.beginjaar)) : [];
    return {
      ...r, naam: planNaam(r), status: planStatus(laatste, nu), verschil: laatste ? planVerschil(laatste, nu) : null,
      vaststellingen: vaststellingen.map((v) => ({ versie: v.versie, vastgesteldOp: v.vastgesteldOp, vermelding: v.vermelding, geregistreerdOp: v.geregistreerdOp, door: v.door })),
      gpp: gpp ? { ...gpp, naam: planNaam(gpp) } : null, japs: japs.map((j) => ({ ...j, naam: planNaam(j) })),
    };
  });
  if (!p) return null;
  const acties = await lijstActies(ctx, { planId: p.id, status: "alle", limiet: 1000 });
  return { ...p, acties };
}

/** Een vroegere vaststelling (vaste momentopname). */
export async function haalVaststelling(ctx: BedrijfsContext, planId: string, versie: number) {
  vereisRecht(ctx, "acties.lezen");
  if (!UUID.test(planId) || !Number.isInteger(versie) || versie < 1) return null;
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [v] = await tx.select({
      versie: planVaststelling.versie, vastgesteldOp: planVaststelling.vastgesteldOp, vermelding: planVaststelling.vermelding,
      geregistreerdOp: planVaststelling.geregistreerdOp, door: user.name, momentopname: planVaststelling.momentopname,
    }).from(planVaststelling).leftJoin(user, eq(user.id, planVaststelling.geregistreerdDoor))
      .where(and(eq(planVaststelling.bedrijfId, ctx.bedrijf.id), eq(planVaststelling.planId, planId), eq(planVaststelling.versie, versie)));
    if (!v) return null;
    const m = v.momentopname as Momentopname;
    return { ...v, momentopname: m, naam: planNaam(m.plan) };
  });
}

/** Nieuw GPP of JAP (module bewerken). */
export async function maakPlan(ctx: BedrijfsContext, invoer: PlanInvoer) {
  vereisRecht(ctx, "acties.beheren");
  const g = controleerPlan(invoer);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [r] = await tx.insert(plan).values({
      bedrijfId: ctx.bedrijf.id, ...g, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    }).returning({ id: plan.id });
    return { id: r.id, naam: planNaam(g) };
  }).catch(vertaalActiefout);
}

/** Titel, periode (GPP), inleiding en GPP-koppeling (JAP) wijzigen. De soort blijft. */
export async function wijzigPlan(ctx: BedrijfsContext, id: string, invoer: Omit<PlanInvoer, "soort">) {
  vereisRecht(ctx, "acties.beheren");
  if (!UUID.test(id)) throw new KisFout("Onbekend plan.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [p] = await tx.select().from(plan).where(and(eq(plan.id, id), eq(plan.bedrijfId, ctx.bedrijf.id))).for("update");
    if (!p) throw new KisFout("Onbekend plan.");
    const g = controleerPlan({ ...invoer, soort: p.soort }, { soortVast: p.soort as PlanSoort });
    await tx.update(plan).set({ ...g, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(plan.id, p.id), eq(plan.bedrijfId, ctx.bedrijf.id)));
  }).catch(vertaalActiefout);
}

/**
 * Plan vaststellen: datum (vandaag of vroeger) en vrije vermelding (bv. advies
 * van het overlegorgaan). De databank legt de momentopname vast en nummert
 * de versie. Een volgende vaststelling maakt een nieuwe versie.
 */
export async function stelPlanVast(ctx: BedrijfsContext, id: string, invoer: { vastgesteldOp: string; vermelding?: string }) {
  vereisRecht(ctx, "acties.beheren");
  if (!UUID.test(id)) throw new KisFout("Onbekend plan.");
  const datum = leesDatum(invoer.vastgesteldOp, "Datum van vaststelling");
  if (!datum) throw new KisFout("Geef de datum van vaststelling.");
  const vermelding = (invoer.vermelding ?? "").trim();
  if (vermelding.length > MAX_VERMELDING) throw new KisFout(`De vermelding is te lang (maximaal ${MAX_VERMELDING} tekens).`);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [p] = await tx.select({ id: plan.id }).from(plan).where(and(eq(plan.id, id), eq(plan.bedrijfId, ctx.bedrijf.id)));
    if (!p) throw new KisFout("Onbekend plan.");
    const [r] = await tx.insert(planVaststelling).values({
      bedrijfId: ctx.bedrijf.id, planId: p.id, versie: 0, vastgesteldOp: datum, vermelding: vermelding || null,
      momentopname: {}, geregistreerdDoor: ctx.gebruiker.id,
    }).returning({ versie: planVaststelling.versie });
    return r.versie;
  }).catch(vertaalActiefout);
}

/** Actieve opnames in een plan (voor tests en controles). */
export async function actieIdsInPlan(ctx: BedrijfsContext, planId: string): Promise<string[]> {
  vereisRecht(ctx, "acties.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) =>
    (await tx.select({ id: planopname.actieId }).from(planopname)
      .where(and(eq(planopname.bedrijfId, ctx.bedrijf.id), eq(planopname.planId, planId), isNull(planopname.verwijderdOp))))
      .map((r) => r.id));
}
