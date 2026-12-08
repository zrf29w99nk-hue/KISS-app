/**
 * Toegangslaag: de enige plek waar bedrijven, toegangen en modules gelezen en
 * gewijzigd worden. Elke functie controleert zelf de rechten van de gebruiker,
 * los van wat het scherm toont. Schermen en serveracties roepen enkel deze
 * functies aan.
 *
 * Eerste verdedigingslinie: deze controles en de expliciete filter op bedrijf.
 * Tweede verdedigingslinie: rijbeveiliging in de databank (metBedrijf e.a.).
 */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb, metBedrijf, metGebruiker, metPlatform, metUitvoerder } from "@/db";
import { account, bedrijf, bedrijfModule, toegang, user } from "@/db/schema";
import { MODULES, vindModule } from "@/modules/registry";
import { heeftRecht, isBeheerrol, isRol, rechtenVan, type Recht, type Rol } from "./rechten";

/** Fout met een boodschap die veilig aan de gebruiker getoond mag worden. */
export class KisFout extends Error {}
/** De gebruiker heeft geen toegang tot dit bedrijf of mist het nodige recht. */
export class GeenToegang extends KisFout {
  constructor(boodschap = "Je hebt geen toegang tot deze functie.") { super(boodschap); }
}

export interface Gebruiker {
  id: string;
  naam: string;
  email: string;
  kisBeheerder: boolean;
}

export interface BedrijfsContext {
  gebruiker: Gebruiker;
  bedrijf: { id: string; naam: string };
  rol: Rol;
  rechten: readonly Recht[];
}

export function vereisRecht(ctx: BedrijfsContext, recht: Recht): void {
  if (!heeftRecht(ctx.rol, recht)) throw new GeenToegang();
}

function normaliseerEmail(email: string): string {
  return email.trim().toLowerCase();
}

function vereisTekst(waarde: string, veld: string, max = 200): string {
  const t = waarde.trim();
  if (!t) throw new KisFout(`${veld} is verplicht.`);
  if (t.length > max) throw new KisFout(`${veld} is te lang (maximaal ${max} tekens).`);
  return t;
}

function geldigEmail(email: string): string {
  const e = normaliseerEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new KisFout("Dit e-mailadres is niet geldig.");
  return e;
}

/* ------------------------------------------------------------------ */
/* Bedrijfskeuze                                                       */
/* ------------------------------------------------------------------ */

/** Bedrijven waartoe de gebruiker actieve toegang heeft. */
export async function mijnBedrijven(gebruikerId: string) {
  return metGebruiker(gebruikerId, (tx) =>
    tx.select({ id: bedrijf.id, naam: bedrijf.naam, rol: toegang.rol })
      .from(toegang)
      .innerJoin(bedrijf, eq(bedrijf.id, toegang.bedrijfId))
      .where(and(eq(toegang.gebruikerId, gebruikerId), isNull(toegang.ingetrokkenOp)))
      .orderBy(asc(bedrijf.naam)));
}

/**
 * Stelt de context op voor werken in één bedrijf. Geeft null als de gebruiker
 * (nog) geen actieve toegang heeft. Wordt bij elke opvraging opnieuw bepaald,
 * zodat een ingetrokken toegang onmiddellijk geldt.
 */
export async function laadBedrijfsContext(gebruiker: Gebruiker, bedrijfId: string): Promise<BedrijfsContext | null> {
  if (!/^[0-9a-f-]{36}$/i.test(bedrijfId)) return null;
  const rij = await metBedrijf(gebruiker.id, bedrijfId, async (tx) => {
    const [r] = await tx.select({ id: bedrijf.id, naam: bedrijf.naam, rol: toegang.rol })
      .from(toegang)
      .innerJoin(bedrijf, eq(bedrijf.id, toegang.bedrijfId))
      .where(and(eq(toegang.bedrijfId, bedrijfId), eq(toegang.gebruikerId, gebruiker.id), isNull(toegang.ingetrokkenOp)));
    return r;
  });
  if (!rij || !isRol(rij.rol)) return null;
  return { gebruiker, bedrijf: { id: rij.id, naam: rij.naam }, rol: rij.rol, rechten: rechtenVan(rij.rol) };
}

/* ------------------------------------------------------------------ */
/* Modules (abonnement)                                                */
/* ------------------------------------------------------------------ */

/** Slugs van de modules die dit bedrijf heeft: basismodules plus aangezette modules. */
export async function actieveModules(ctx: BedrijfsContext): Promise<Set<string>> {
  const rijen = await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({ slug: bedrijfModule.moduleSlug }).from(bedrijfModule)
      .where(and(eq(bedrijfModule.bedrijfId, ctx.bedrijf.id), eq(bedrijfModule.actief, true))));
  const set = new Set(MODULES.filter((m) => m.basis).map((m) => m.slug));
  for (const r of rijen) set.add(r.slug);
  return set;
}

export async function moduleBeschikbaar(ctx: BedrijfsContext, slug: string): Promise<boolean> {
  return (await actieveModules(ctx)).has(slug);
}

/* ------------------------------------------------------------------ */
/* Bedrijfsinstellingen                                                */
/* ------------------------------------------------------------------ */

export async function wijzigBedrijfsnaam(ctx: BedrijfsContext, naam: string) {
  vereisRecht(ctx, "bedrijf.instellingen");
  const n = vereisTekst(naam, "Bedrijfsnaam");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.update(bedrijf).set({ naam: n, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(eq(bedrijf.id, ctx.bedrijf.id)));
}

/* ------------------------------------------------------------------ */
/* Gebruikers en toegang binnen het actieve bedrijf                    */
/* ------------------------------------------------------------------ */

export async function lijstToegang(ctx: BedrijfsContext, metIngetrokken = false) {
  vereisRecht(ctx, "bedrijf.toegang_beheren");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      id: toegang.id, rol: toegang.rol, toegekendOp: toegang.toegekendOp, ingetrokkenOp: toegang.ingetrokkenOp,
      gebruikerId: user.id, naam: user.name, email: user.email,
    })
      .from(toegang)
      .innerJoin(user, eq(user.id, toegang.gebruikerId))
      .where(and(eq(toegang.bedrijfId, ctx.bedrijf.id), metIngetrokken ? undefined : isNull(toegang.ingetrokkenOp)))
      .orderBy(asc(user.name), asc(toegang.toegekendOp)));
}

/** Tijdelijk wachtwoord: leesbaar, zonder verwarrende tekens zoals 0/O en 1/l. */
export function maakTijdelijkWachtwoord(): string {
  const tekens = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const ruw = Array.from(bytes, (b) => tekens[b % tekens.length]).join("");
  return `${ruw.slice(0, 4)}-${ruw.slice(4, 8)}-${ruw.slice(8, 12)}-${ruw.slice(12, 16)}`;
}

/**
 * Zoekt een account op e-mailadres, of maakt er een aan met een tijdelijk
 * wachtwoord dat bij de eerste aanmelding gewijzigd moet worden.
 */
async function zoekOfMaakAccount(uitvoerderId: string, email: string, naam: string | undefined) {
  const db = getDb();
  const [bestaand] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (bestaand) return { gebruikerId: bestaand.id, tijdelijkWachtwoord: undefined as string | undefined };

  const n = vereisTekst(naam ?? "", "Naam (voor een nieuw account)");
  const tijdelijkWachtwoord = maakTijdelijkWachtwoord();
  const hash = await hashPassword(tijdelijkWachtwoord);
  const id = crypto.randomUUID();
  await metUitvoerder(uitvoerderId, async (tx) => {
    await tx.insert(user).values({ id, name: n, email, wachtwoordWijzigen: true });
    await tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
  });
  return { gebruikerId: id, tijdelijkWachtwoord };
}

export interface NieuweToegang { email: string; naam?: string; rol: string }

/**
 * Geeft een (bestaand of nieuw) account toegang tot het actieve bedrijf.
 * Geeft het tijdelijke wachtwoord terug als er een nieuw account werd aangemaakt.
 */
export async function kenToegangToe(ctx: BedrijfsContext, invoer: NieuweToegang) {
  vereisRecht(ctx, "bedrijf.toegang_beheren");
  if (!isRol(invoer.rol)) throw new KisFout("Kies een geldige rol.");
  const email = geldigEmail(invoer.email);
  const { gebruikerId, tijdelijkWachtwoord } = await zoekOfMaakAccount(ctx.gebruiker.id, email, invoer.naam);
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const [actief] = await tx.select({ id: toegang.id }).from(toegang)
      .where(and(eq(toegang.bedrijfId, ctx.bedrijf.id), eq(toegang.gebruikerId, gebruikerId), isNull(toegang.ingetrokkenOp)));
    if (actief) throw new KisFout("Deze persoon heeft al toegang tot dit bedrijf. Wijzig eventueel de rol.");
    await tx.insert(toegang).values({ bedrijfId: ctx.bedrijf.id, gebruikerId, rol: invoer.rol, toegekendDoor: ctx.gebruiker.id });
  });
  return { tijdelijkWachtwoord };
}

async function telBeheerders(tx: Parameters<Parameters<typeof metBedrijf>[2]>[0], bedrijfId: string) {
  const rijen = await tx.select({ rol: toegang.rol }).from(toegang)
    .where(and(eq(toegang.bedrijfId, bedrijfId), isNull(toegang.ingetrokkenOp)));
  return rijen.filter((r) => isRol(r.rol) && isBeheerrol(r.rol)).length;
}

async function haalActieveToegang(tx: Parameters<Parameters<typeof metBedrijf>[2]>[0], ctx: BedrijfsContext, toegangId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(toegangId)) throw new KisFout("Onbekende toegang.");
  // Vergrendel de toegangen van dit bedrijf, zodat twee gelijktijdige
  // wijzigingen niet samen de laatste beheerder kunnen verwijderen.
  await tx.execute(sql`select id from toegang where bedrijf_id = ${ctx.bedrijf.id} and ingetrokken_op is null for update`);
  const [rij] = await tx.select().from(toegang)
    .where(and(eq(toegang.id, toegangId), eq(toegang.bedrijfId, ctx.bedrijf.id), isNull(toegang.ingetrokkenOp)));
  if (!rij || !isRol(rij.rol)) throw new KisFout("Deze toegang bestaat niet (meer) in dit bedrijf.");
  return { ...rij, rol: rij.rol };
}

/** Wijzigt de rol: de oude toegang wordt ingetrokken en een nieuwe aangemaakt (historiek blijft). */
export async function wijzigRol(ctx: BedrijfsContext, toegangId: string, nieuweRol: string) {
  vereisRecht(ctx, "bedrijf.toegang_beheren");
  if (!isRol(nieuweRol)) throw new KisFout("Kies een geldige rol.");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const oud = await haalActieveToegang(tx, ctx, toegangId);
    if (oud.rol === nieuweRol) return;
    if (isBeheerrol(oud.rol) && !isBeheerrol(nieuweRol) && (await telBeheerders(tx, ctx.bedrijf.id)) <= 1) {
      throw new KisFout("Dit is de laatste beheerder van het bedrijf. Geef eerst iemand anders de rol bedrijfsadmin of consultant.");
    }
    const nu = new Date();
    await tx.update(toegang).set({ ingetrokkenOp: nu, ingetrokkenDoor: ctx.gebruiker.id }).where(eq(toegang.id, oud.id));
    await tx.insert(toegang).values({ bedrijfId: ctx.bedrijf.id, gebruikerId: oud.gebruikerId, rol: nieuweRol, toegekendDoor: ctx.gebruiker.id, toegekendOp: nu });
  });
}

export async function trekToegangIn(ctx: BedrijfsContext, toegangId: string) {
  vereisRecht(ctx, "bedrijf.toegang_beheren");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const oud = await haalActieveToegang(tx, ctx, toegangId);
    if (isBeheerrol(oud.rol) && (await telBeheerders(tx, ctx.bedrijf.id)) <= 1) {
      throw new KisFout("Dit is de laatste beheerder van het bedrijf. Geef eerst iemand anders de rol bedrijfsadmin of consultant.");
    }
    await tx.update(toegang).set({ ingetrokkenOp: new Date(), ingetrokkenDoor: ctx.gebruiker.id }).where(eq(toegang.id, oud.id));
  });
}

/* ------------------------------------------------------------------ */
/* KIS-beheer: bedrijven en abonnement                                 */
/* ------------------------------------------------------------------ */

/** Controleert in de databank (niet in de sessie) of iemand KIS-beheerder is. */
export async function vereisKisBeheerder(gebruikerId: string): Promise<void> {
  const [rij] = await getDb().select({ ok: user.kisBeheerder, geblokkeerd: user.geblokkeerd })
    .from(user).where(eq(user.id, gebruikerId));
  if (!rij?.ok || rij.geblokkeerd) throw new GeenToegang("Enkel een KIS-beheerder kan dit.");
}

/** Overzicht voor de KIS-beheerder: namen en aantallen, geen bedrijfsinhoud. */
export async function alleBedrijven(gebruikerId: string) {
  await vereisKisBeheerder(gebruikerId);
  return metPlatform(gebruikerId, (tx) =>
    tx.select({
      id: bedrijf.id, naam: bedrijf.naam, aangemaaktOp: bedrijf.aangemaaktOp,
      gebruikers: sql<number>`(select count(*)::int from toegang t where t.bedrijf_id = ${bedrijf.id} and t.ingetrokken_op is null)`,
    }).from(bedrijf).orderBy(asc(bedrijf.naam)));
}

/** Maakt een bedrijf aan met meteen een eerste beheerder (bedrijfsadmin of consultant). */
export async function maakBedrijf(gebruikerId: string, invoer: { naam: string; beheerder: NieuweToegang }) {
  await vereisKisBeheerder(gebruikerId);
  const naam = vereisTekst(invoer.naam, "Bedrijfsnaam");
  if (!isRol(invoer.beheerder.rol) || !isBeheerrol(invoer.beheerder.rol)) {
    throw new KisFout("De eerste beheerder moet bedrijfsadmin of consultant zijn.");
  }
  const email = geldigEmail(invoer.beheerder.email);
  const { gebruikerId: beheerderId, tijdelijkWachtwoord } = await zoekOfMaakAccount(gebruikerId, email, invoer.beheerder.naam);
  const bedrijfId = await metPlatform(gebruikerId, async (tx) => {
    const [b] = await tx.insert(bedrijf).values({ naam, aangemaaktDoor: gebruikerId, gewijzigdDoor: gebruikerId }).returning({ id: bedrijf.id });
    await tx.insert(toegang).values({ bedrijfId: b.id, gebruikerId: beheerderId, rol: invoer.beheerder.rol, toegekendDoor: gebruikerId });
    return b.id;
  });
  return { bedrijfId, tijdelijkWachtwoord };
}

export async function modulesVanBedrijf(gebruikerId: string, bedrijfId: string) {
  await vereisKisBeheerder(gebruikerId);
  const rijen = await metPlatform(gebruikerId, (tx) =>
    tx.select({ slug: bedrijfModule.moduleSlug, actief: bedrijfModule.actief }).from(bedrijfModule)
      .where(eq(bedrijfModule.bedrijfId, bedrijfId)));
  const aan = new Set(rijen.filter((r) => r.actief).map((r) => r.slug));
  return MODULES.map((m) => ({ ...m, actief: m.basis || aan.has(m.slug) }));
}

export async function zetModule(gebruikerId: string, bedrijfId: string, slug: string, actief: boolean) {
  await vereisKisBeheerder(gebruikerId);
  const m = vindModule(slug);
  if (!m) throw new KisFout("Onbekende module.");
  if (m.basis) throw new KisFout("Een basismodule staat altijd aan.");
  await metPlatform(gebruikerId, (tx) =>
    tx.insert(bedrijfModule).values({ bedrijfId, moduleSlug: slug, actief, gewijzigdDoor: gebruikerId })
      .onConflictDoUpdate({
        target: [bedrijfModule.bedrijfId, bedrijfModule.moduleSlug],
        set: { actief, gewijzigdOp: new Date(), gewijzigdDoor: gebruikerId },
      }));
}
