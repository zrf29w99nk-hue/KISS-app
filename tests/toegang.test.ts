/**
 * Klantenscheiding en rechten. Deze tests proberen bewust gegevens van een
 * ander bedrijf te lezen of te wijzigen en verwachten dat dat mislukt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { sql } from "drizzle-orm";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { metBedrijf, metGebruiker, sluitDb } from "../src/db";
import { bedrijfModule, toegang } from "../src/db/schema";
import {
  actieveModules, GeenToegang, kenToegangToe, KisFout, laadBedrijfsContext, lijstToegang, maakBedrijf,
  mijnBedrijven, moduleBeschikbaar, trekToegangIn, wijzigBedrijfsnaam, wijzigRol, zetModule, alleBedrijven,
  type BedrijfsContext, type Gebruiker,
} from "../src/kern/toegang";

describe.skipIf(!metDatabank)("klantenscheiding en toegang (databank)", () => {
  let c: postgres.Sql;
  let beheerder: Gebruiker, consultant: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, buitenstaander: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    consultant = await maakTestAccount(c, "Consultant");
    adminA = await maakTestAccount(c, "AdminA");
    gewoneA = await maakTestAccount(c, "GewoneA");
    buitenstaander = await maakTestAccount(c, "Buiten");

    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "bedrijfsadmin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: consultant.email, rol: "consultant" } })).bedrijfId;
    await kenToegangToe(await ctx(adminA, A), { email: consultant.email, rol: "consultant" });
    await kenToegangToe(await ctx(adminA, A), { email: gewoneA.email, rol: "gebruiker" });
    await zetModule(beheerder.id, B, "agenda", true);
  });

  afterAll(async () => { await c?.end(); await sluitDb(); });

  it("consultant ziet zijn twee bedrijven, een gewone gebruiker enkel het eigen bedrijf", async () => {
    expect((await mijnBedrijven(consultant.id)).map((b) => b.naam)).toEqual(["Bedrijf A", "Bedrijf B"]);
    expect((await mijnBedrijven(gewoneA.id)).map((b) => b.naam)).toEqual(["Bedrijf A"]);
    expect(await mijnBedrijven(buitenstaander.id)).toEqual([]);
  });

  it("zonder toegang is er geen bedrijfscontext, ook niet met een geldig bedrijfsnummer", async () => {
    expect(await laadBedrijfsContext(buitenstaander, A)).toBeNull();
    expect(await laadBedrijfsContext(gewoneA, B)).toBeNull();
    expect(await laadBedrijfsContext(beheerder, A)).toBeNull(); // KIS-beheerder heeft geen gegevenstoegang
    expect(await laadBedrijfsContext(consultant, "geen-uuid")).toBeNull();
  });

  it("de databank geeft binnen bedrijf A geen rijen van bedrijf B, zelfs zonder filter in de code", async () => {
    const rijen = await metBedrijf(consultant.id, A, (tx) => tx.select().from(toegang));
    // Enkel toegangen van A, plus de eigen toegang van de consultant tot B (nodig voor de bedrijfskeuze).
    for (const r of rijen) expect(r.bedrijfId === A || r.gebruikerId === consultant.id).toBe(true);
    expect(rijen.some((r) => r.bedrijfId === B && r.gebruikerId !== consultant.id)).toBe(false);

    const modulesInA = await metBedrijf(consultant.id, A, (tx) => tx.select().from(bedrijfModule));
    expect(modulesInA).toEqual([]); // de module van B is onzichtbaar
    const modulesInB = await metBedrijf(consultant.id, B, (tx) => tx.select().from(bedrijfModule));
    expect(modulesInB.map((m) => m.moduleSlug)).toEqual(["agenda"]);
  });

  it("de databank weigert schrijven naar een ander bedrijf dan het actieve", async () => {
    await expect(metBedrijf(consultant.id, A, (tx) =>
      tx.insert(toegang).values({ bedrijfId: B, gebruikerId: gewoneA.id, rol: "gebruiker", toegekendDoor: consultant.id }),
    )).rejects.toThrow();
    await expect(metBedrijf(consultant.id, A, (tx) =>
      tx.insert(bedrijfModule).values({ bedrijfId: B, moduleSlug: "audit", actief: true, gewijzigdDoor: consultant.id }),
    )).rejects.toThrow();
    // Een update op B vanuit A raakt niets.
    const gewijzigd = await metBedrijf(consultant.id, A, (tx) =>
      tx.execute(sql`update bedrijf set naam = 'gekaapt' where id = ${B} returning id`));
    expect(gewijzigd.length).toBe(0);
  });

  it("de databank weigert verwijderen, ook binnen het eigen bedrijf", async () => {
    await expect(metBedrijf(adminA.id, A, (tx) => tx.execute(sql`delete from toegang where bedrijf_id = ${A}`))).rejects.toThrow();
  });

  it("zonder actief bedrijf ziet de databank geen modules en geen vreemde toegangen", async () => {
    const m = await metGebruiker(gewoneA.id, (tx) => tx.select().from(bedrijfModule));
    expect(m).toEqual([]);
    const t = await metGebruiker(gewoneA.id, (tx) => tx.select().from(toegang));
    expect(t.every((r) => r.gebruikerId === gewoneA.id)).toBe(true);
  });

  it("een gewone gebruiker kan instellingen en toegang niet beheren, ook niet rechtstreeks", async () => {
    const g = await ctx(gewoneA, A);
    await expect(lijstToegang(g)).rejects.toBeInstanceOf(GeenToegang);
    await expect(wijzigBedrijfsnaam(g, "Nieuw")).rejects.toBeInstanceOf(GeenToegang);
    await expect(kenToegangToe(g, { email: buitenstaander.email, rol: "bedrijfsadmin" })).rejects.toBeInstanceOf(GeenToegang);
  });

  it("enkel een KIS-beheerder maakt bedrijven aan en zet modules", async () => {
    await expect(maakBedrijf(adminA.id, { naam: "X", beheerder: { email: adminA.email, rol: "bedrijfsadmin" } })).rejects.toBeInstanceOf(GeenToegang);
    await expect(zetModule(consultant.id, A, "audit", true)).rejects.toBeInstanceOf(GeenToegang);
    await expect(alleBedrijven(adminA.id)).rejects.toBeInstanceOf(GeenToegang);
  });

  it("modules: basismodules altijd aan, andere enkel volgens abonnement en per bedrijf", async () => {
    expect(await moduleBeschikbaar(await ctx(consultant, A), "logboek")).toBe(true);
    expect(await moduleBeschikbaar(await ctx(consultant, A), "agenda")).toBe(false);
    expect(await moduleBeschikbaar(await ctx(consultant, B), "agenda")).toBe(true);
    expect((await actieveModules(await ctx(gewoneA, A))).has("agenda")).toBe(false);
  });

  it("een rolwijziging bewaart de historiek en geldt onmiddellijk", async () => {
    const a = await ctx(adminA, A);
    const rij = (await lijstToegang(a)).find((t) => t.gebruikerId === gewoneA.id)!;
    await wijzigRol(a, rij.id, "preventiemedewerker");
    expect((await ctx(gewoneA, A)).rol).toBe("preventiemedewerker");
    const historiek = (await lijstToegang(a, true)).filter((t) => t.gebruikerId === gewoneA.id);
    expect(historiek.length).toBe(2);
    expect(historiek.filter((t) => t.ingetrokkenOp === null).length).toBe(1);
  });

  it("ingetrokken toegang geldt onmiddellijk", async () => {
    const a = await ctx(adminA, A);
    const rij = (await lijstToegang(a)).find((t) => t.gebruikerId === gewoneA.id)!;
    await trekToegangIn(a, rij.id);
    expect(await laadBedrijfsContext(gewoneA, A)).toBeNull();
    expect(await mijnBedrijven(gewoneA.id)).toEqual([]);
  });

  it("de laatste beheerder kan niet verdwijnen", async () => {
    const b = await ctx(consultant, B);
    const eigen = (await lijstToegang(b)).find((t) => t.gebruikerId === consultant.id)!;
    await expect(trekToegangIn(b, eigen.id)).rejects.toBeInstanceOf(KisFout);
    await expect(wijzigRol(b, eigen.id, "gebruiker")).rejects.toBeInstanceOf(KisFout);
  });

  it("een beheerder kan geen toegang van een ander bedrijf wijzigen via een gekend nummer", async () => {
    const b = await ctx(consultant, B);
    const vreemd = (await lijstToegang(await ctx(adminA, A))).find((t) => t.gebruikerId === adminA.id)!;
    await expect(trekToegangIn(b, vreemd.id)).rejects.toBeInstanceOf(KisFout);
    expect(await laadBedrijfsContext(adminA, A)).not.toBeNull();
  });

  it("een nieuw account krijgt een tijdelijk wachtwoord en moet dat wijzigen", async () => {
    const r = await kenToegangToe(await ctx(adminA, A), { email: "Nieuw@Test.kis", naam: "Nieuwe Persoon", rol: "gebruiker" });
    expect(r.tijdelijkWachtwoord).toMatch(/^[\w]{4}-[\w]{4}-[\w]{4}-[\w]{4}$/);
    const [u] = await c`select email, wachtwoord_wijzigen from auth_user where email = 'nieuw@test.kis'`;
    expect(u.wachtwoord_wijzigen).toBe(true);
    await expect(kenToegangToe(await ctx(adminA, A), { email: "nieuw@test.kis", rol: "gebruiker" })).rejects.toBeInstanceOf(KisFout);
  });
});
