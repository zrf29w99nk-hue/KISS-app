/**
 * Technisch activiteitenlog: lezen en leesbaar maken.
 *
 * Schrijven gebeurt uitsluitend door de databank (triggers in migratie 0003),
 * zodat geen enkele wijziging buiten het log kan blijven. Dit bestand bevat
 * enkel het opvragen (met rechtencontrole) en de vertaling naar gewone zinnen.
 */
import { and, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { metBedrijf, metPlatform } from "@/db";
import { activiteitLog, bestand, user } from "@/db/schema";
import { vindModule } from "@/modules/registry";
import { NIVEAU_NAMEN, isNiveau, rolNaam } from "./rechten";
import { vereisKisBeheerder, vereisRecht, type BedrijfsContext } from "./toegang";

export const LOG_PAGINA = 100;

export interface LogRij {
  id: number;
  tijdstip: Date;
  gebruikerId: string | null;
  tabel: string;
  objectId: string | null;
  handeling: string;
  wijzigingen: Record<string, { oud: unknown; nieuw: unknown }>;
}

export interface LogContext {
  /** gebruiker-id → naam */
  namen: Map<string, string>;
  /** bestand-id → bestandsnaam */
  bestanden: Map<string, string>;
}

/** Ids van personen en bestanden waarnaar een logrij verwijst (voor het opzoeken van namen). */
function verwijzingen(rijen: LogRij[]) {
  const personen = new Set<string>();
  const bestanden = new Set<string>();
  for (const r of rijen) {
    if (r.gebruikerId) personen.add(r.gebruikerId);
    if (r.tabel === "auth_user" && r.objectId) personen.add(r.objectId);
    const gid = r.wijzigingen.gebruiker_id;
    if (gid && typeof gid.nieuw === "string") personen.add(gid.nieuw);
    if (r.tabel === "bestand" && r.objectId) bestanden.add(r.objectId);
    if (r.tabel === "toegang_module" && r.objectId) personen.add(r.objectId.split("/")[0]);
    const bid = r.wijzigingen.bestand_id;
    if (bid && typeof bid.nieuw === "string") bestanden.add(bid.nieuw);
  }
  return { personen: [...personen], bestanden: [...bestanden] };
}

/** Het log van het actieve bedrijf, nieuwste eerst. Enkel voor bedrijfsbeheerders. */
export async function leesBedrijfslog(ctx: BedrijfsContext, opties: { voor?: number } = {}) {
  vereisRecht(ctx, "bedrijf.activiteitenlog");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const rijen = (await tx.select().from(activiteitLog)
      .where(and(eq(activiteitLog.bedrijfId, ctx.bedrijf.id), opties.voor ? lt(activiteitLog.id, opties.voor) : undefined))
      .orderBy(desc(activiteitLog.id))
      .limit(LOG_PAGINA)) as LogRij[];
    const v = verwijzingen(rijen);
    const namen = v.personen.length
      ? await tx.select({ id: user.id, naam: user.name }).from(user).where(inArray(user.id, v.personen)) : [];
    const bestanden = v.bestanden.length
      ? await tx.select({ id: bestand.id, naam: bestand.naam }).from(bestand).where(inArray(bestand.id, v.bestanden)) : [];
    return {
      rijen,
      context: {
        namen: new Map(namen.map((n) => [n.id, n.naam])),
        bestanden: new Map(bestanden.map((b) => [b.id, b.naam])),
      } satisfies LogContext,
    };
  });
}

/** Accountlog (niet bedrijfsgebonden) voor de KIS-beheerder. Bevat geen bedrijfsgegevens. */
export async function leesAccountlog(gebruikerId: string, opties: { voor?: number } = {}) {
  await vereisKisBeheerder(gebruikerId);
  return metPlatform(gebruikerId, async (tx) => {
    const rijen = (await tx.select().from(activiteitLog)
      .where(and(isNull(activiteitLog.bedrijfId), opties.voor ? lt(activiteitLog.id, opties.voor) : undefined))
      .orderBy(desc(activiteitLog.id))
      .limit(LOG_PAGINA)) as LogRij[];
    const v = verwijzingen(rijen);
    const namen = v.personen.length
      ? await tx.select({ id: user.id, naam: user.name }).from(user).where(inArray(user.id, v.personen)) : [];
    return { rijen, context: { namen: new Map(namen.map((n) => [n.id, n.naam])), bestanden: new Map() } satisfies LogContext };
  });
}

/* ------------------------------------------------------------------ */
/* Leesbare omschrijving                                               */
/* ------------------------------------------------------------------ */

const VELDNAMEN: Record<string, string> = {
  naam: "naam", rol: "rol", actief: "actief", name: "naam", email: "e-mailadres",
  kis_beheerder: "KIS-beheerder", geblokkeerd: "geblokkeerd", wachtwoord_wijzigen: "moet wachtwoord wijzigen",
  ingetrokken_op: "ingetrokken op", verwijderd_op: "verwijderd op", beeindigd_op: "beëindigd op",
  te_bewaren: "te bewaren", fysiek_verwijderd_op: "fysiek verwijderd op",
  rapporteert_aan_id: "rapporteert aan", module_slug: "module",
};

export function veldnaam(veld: string): string {
  return VELDNAMEN[veld] ?? veld.replaceAll("_", " ");
}


const tekst = (w: unknown) => (w === null || w === undefined ? "leeg" : typeof w === "boolean" ? (w ? "ja" : "nee") : String(w));

/** Eén zin die zegt wat er gebeurde. De details per veld toont het scherm apart. */
export function beschrijf(r: LogRij, c: LogContext): string {
  const w = r.wijzigingen;
  const nieuw = (veld: string) => w[veld]?.nieuw;
  const oud = (veld: string) => w[veld]?.oud;
  const persoon = (id: unknown) => (typeof id === "string" ? c.namen.get(id) ?? "onbekende persoon" : "onbekende persoon");
  const bestandsnaam = (id: unknown) => (typeof id === "string" ? c.bestanden.get(id) ?? "een bestand" : "een bestand");

  switch (`${r.tabel}:${r.handeling}`) {
    case "bedrijf:toegevoegd":
      return `Bedrijf aangemaakt: ${tekst(nieuw("naam"))}`;
    case "bedrijf:gewijzigd":
      if ("naam" in w) return `Bedrijfsnaam gewijzigd van "${tekst(oud("naam"))}" naar "${tekst(nieuw("naam"))}"`;
      break;
    case "toegang:toegevoegd":
      return `Toegang gegeven aan ${persoon(nieuw("gebruiker_id"))} als ${rolNaam(nieuw("rol"))}`;
    case "toegang:gewijzigd":
      if ("ingetrokken_op" in w && nieuw("ingetrokken_op")) return "Toegang ingetrokken (of vervangen door een nieuwe rol)";
      break;
    case "bedrijf_module:toegevoegd":
    case "bedrijf_module:gewijzigd": {
      const m = vindModule(r.objectId ?? "");
      return `Module ${m?.naam ?? r.objectId} ${nieuw("actief") ? "aangezet" : "uitgezet"} in het abonnement`;
    }
    case "toegang_module:toegevoegd":
    case "toegang_module:gewijzigd": {
      const [gid, slug] = (r.objectId ?? "").split("/");
      const n = nieuw("niveau");
      return `Module ${vindModule(slug ?? "")?.naam ?? slug} voor ${persoon(gid)}: ${isNiveau(n) ? NIVEAU_NAMEN[n] : tekst(n)}`;
    }
    case "bestand:toegevoegd":
      return `Bestand opgeladen: ${tekst(nieuw("naam"))}`;
    case "bestand:gewijzigd":
      if ("verwijderd_op" in w && nieuw("verwijderd_op")) return `Bestand verwijderd (gemarkeerd, inhoud bewaard): ${bestandsnaam(r.objectId)}`;
      break;
    case "bestand_gebruik:toegevoegd":
      return `${bestandsnaam(nieuw("bestand_id"))} gekoppeld aan ${tekst(nieuw("eigenaar_type"))}`;
    case "bestand_gebruik:gewijzigd":
      if ("beeindigd_op" in w) return "Koppeling van een bestand beëindigd";
      break;
    case "auth_user:toegevoegd":
      return `Account aangemaakt voor ${tekst(nieuw("name"))} (${tekst(nieuw("email"))})`;
    case "auth_user:wachtwoord_gewijzigd":
      return `Wachtwoord gewijzigd van ${persoon(r.objectId)}`;
    case "auth_user:gewijzigd":
      return `Account van ${persoon(r.objectId)} gewijzigd: ${Object.keys(w).map(veldnaam).join(", ")}`;
  }
  const velden = Object.keys(w).map(veldnaam).join(", ");
  return `${r.tabel} ${r.handeling}${velden ? `: ${velden}` : ""}`;
}

/** Leesbare waarde voor de detailweergave. Tijdstippen in Belgische tijd. */
export function toonWaarde(veld: string, waarde: unknown, c: LogContext): string {
  if (waarde === null || waarde === undefined) return "leeg";
  if (veld === "rol") return rolNaam(waarde);
  if (veld === "niveau" && isNiveau(waarde)) return NIVEAU_NAMEN[waarde];
  if (veld === "gebruiker_id" && typeof waarde === "string") return c.namen.get(waarde) ?? waarde;
  if (veld === "bestand_id" && typeof waarde === "string") return c.bestanden.get(waarde) ?? waarde;
  if (typeof waarde === "string" && /^\d{4}-\d{2}-\d{2}T/.test(waarde)) {
    return new Date(waarde).toLocaleString("nl-BE", { timeZone: "Europe/Brussels" });
  }
  return tekst(waarde);
}
