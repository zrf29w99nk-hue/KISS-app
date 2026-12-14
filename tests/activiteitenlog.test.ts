/**
 * Technisch activiteitenlog: elke wijziging uit stap 1 moet in het log staan,
 * met de juiste persoon, en enkel zichtbaar voor beheerders van dat bedrijf.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { sql } from "drizzle-orm";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { metBedrijf, metUitvoerder, sluitDb } from "../src/db";
import { activiteitLog, user } from "../src/db/schema";
import { eq } from "drizzle-orm";
import {
  GeenToegang, kenToegangToe, laadBedrijfsContext, maakBedrijf, trekToegangIn, wijzigBedrijfsnaam, wijzigRol, zetModule,
  lijstToegang, type BedrijfsContext, type Gebruiker, zetModuleNiveaus } from "../src/kern/toegang";
import { beschrijf, leesAccountlog, leesBedrijfslog } from "../src/kern/activiteitenlog";

describe.skipIf(!metDatabank)("technisch activiteitenlog (databank)", () => {
  let c: postgres.Sql;
  let beheerder: Gebruiker, adminA: Gebruiker, adminB: Gebruiker, gewoneA: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    adminA = await maakTestAccount(c, "AdminA");
    adminB = await maakTestAccount(c, "AdminB");
    gewoneA = await maakTestAccount(c, "GewoneA");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "admin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(adminA, A);
    await kenToegangToe(a, { email: gewoneA.email, rol: "gebruiker" });
    await kenToegangToe(a, { email: "nieuw@test.kis", naam: "Nieuw Account", rol: "gebruiker" });
    await wijzigBedrijfsnaam(a, "Bedrijf A bv");
    const t = (await lijstToegang(a)).find((x) => x.gebruikerId === gewoneA.id)!;
    await zetModuleNiveaus(a, gewoneA.id, { logboek: "bewerken", bibliotheek: "geen" });
    await zetModuleNiveaus(a, gewoneA.id, { logboek: "bewerken" }); // ongewijzigd: geen nieuwe logregel
    await wijzigRol(a, t.id, "admin");
    const t2 = (await lijstToegang(a)).find((x) => x.gebruikerId === gewoneA.id)!;
    await trekToegangIn(a, t2.id);
    await zetModule(beheerder.id, A, "agenda", true);
    await zetModule(beheerder.id, A, "agenda", false);
  });

  afterAll(async () => { await c?.end(); await sluitDb(); });

  it("elke wijziging uit stap 1 staat in het log, met wie het deed", async () => {
    const { rijen, context } = await leesBedrijfslog(await ctx(adminA, A));
    const zinnen = rijen.map((r) => beschrijf(r, context));
    expect(zinnen).toContain("Bedrijf aangemaakt: Bedrijf A");
    expect(zinnen).toContain('Bedrijfsnaam gewijzigd van "Bedrijf A" naar "Bedrijf A bv"');
    expect(zinnen).toContain("Toegang gegeven aan AdminA als Admin");
    expect(zinnen).toContain("Toegang gegeven aan GewoneA als Gebruiker");
    expect(zinnen).toContain("Toegang gegeven aan GewoneA als Admin");
    expect(zinnen.filter((z) => z === "Module Logboek voor GewoneA: Bewerken")).toHaveLength(1);
    expect(zinnen).toContain("Module Bibliotheek voor GewoneA: Niet zichtbaar");
    expect(zinnen.filter((z) => z.startsWith("Toegang ingetrokken")).length).toBe(2); // rolwissel + intrekking
    expect(zinnen).toContain("Module Preventieagenda aangezet in het abonnement");
    expect(zinnen).toContain("Module Preventieagenda uitgezet in het abonnement");

    const naamWijziging = rijen.find((r) => r.tabel === "bedrijf" && r.handeling === "gewijzigd")!;
    expect(naamWijziging.gebruikerId).toBe(adminA.id);
    expect(naamWijziging.wijzigingen).toEqual({ naam: { oud: "Bedrijf A", nieuw: "Bedrijf A bv" } });
    const moduleRij = rijen.find((r) => r.tabel === "bedrijf_module")!;
    expect(moduleRij.gebruikerId).toBe(beheerder.id);
  });

  it("geeft geen gegevens van een ander bedrijf, ook niet via de databank zonder filter", async () => {
    const { rijen } = await leesBedrijfslog(await ctx(adminB, B));
    expect(rijen.length).toBeGreaterThan(0);
    expect(rijen.every((r) => r.tabel !== "bedrijf" || r.wijzigingen.naam?.nieuw !== "Bedrijf A bv")).toBe(true);
    const ruw = await metBedrijf(adminB.id, B, (tx) => tx.select().from(activiteitLog));
    expect(ruw.every((r) => r.bedrijfId === B)).toBe(true);
  });

  it("enkel beheerders van het bedrijf mogen het log lezen", async () => {
    const nieuw = await maakTestAccount(c, "Gewoon2");
    await kenToegangToe(await ctx(adminA, A), { email: nieuw.email, rol: "gebruiker" });
    await expect(leesBedrijfslog(await ctx(nieuw, A))).rejects.toBeInstanceOf(GeenToegang);
    await expect(leesAccountlog(adminA.id)).rejects.toBeInstanceOf(GeenToegang);
  });

  it("de app kan het log niet schrijven, wijzigen of wissen", async () => {
    await expect(metBedrijf(adminA.id, A, (tx) =>
      tx.insert(activiteitLog).values({ bedrijfId: A, tabel: "vals", handeling: "toegevoegd" }))).rejects.toThrow();
    await expect(metBedrijf(adminA.id, A, (tx) =>
      tx.execute(sql`update activiteit_log set handeling = 'vals'`))).rejects.toThrow();
    await expect(metBedrijf(adminA.id, A, (tx) =>
      tx.execute(sql`delete from activiteit_log`))).rejects.toThrow();
    // Zelfs de eigenaar van de databank kan het log niet wijzigen of wissen.
    await expect(c`update activiteit_log set handeling = 'vals'`).rejects.toThrow(/activiteitenlog/);
    await expect(c`delete from activiteit_log`).rejects.toThrow(/activiteitenlog/);
  });

  it("accounts: aanmaak en wachtwoordwijziging gelogd zonder geheime waarden, enkel voor KIS-beheer", async () => {
    const [n] = await c`select id from auth_user where email = 'nieuw@test.kis'`;
    // Wachtwoordwijziging zoals Better Auth die doet, plus de vlag die KIS reset.
    await c`update auth_account set password = 'nieuwe-hash' where user_id = ${n.id}`;
    await metUitvoerder(n.id, (tx) => tx.update(user).set({ wachtwoordWijzigen: false }).where(eq(user.id, n.id)));

    const { rijen, context } = await leesAccountlog(beheerder.id);
    const zinnen = rijen.map((r) => beschrijf(r, context));
    expect(zinnen).toContain("Account aangemaakt voor Nieuw Account (nieuw@test.kis)");
    expect(zinnen).toContain("Wachtwoord gewijzigd van Nieuw Account");
    const aanmaak = rijen.find((r) => r.tabel === "auth_user" && r.handeling === "toegevoegd" && r.objectId === n.id)!;
    expect(aanmaak.gebruikerId).toBe(adminA.id); // wie het account aanmaakte
    expect(JSON.stringify(rijen)).not.toContain("nieuwe-hash");
    expect(rijen.every((r) => r.tabel === "auth_user")).toBe(true);
  });
});
