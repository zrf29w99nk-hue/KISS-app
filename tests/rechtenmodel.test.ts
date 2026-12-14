/**
 * Vereenvoudigd rechtenmodel (BESLIST door Rob, 14/12/2026): admin of
 * gebruiker, per gebruiker per module geen/zien/bewerken, snelle invoer altijd,
 * vertrouwelijk enkel admin, functie en "rapporteert aan" bij de persoon.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import {
  GeenToegang, instelbareModules, kenToegangToe, KisFout, laadBedrijfsContext, lijstToegang, maakBedrijf, moduleNiveau,
  moduleNiveausVanBedrijf, neemRechtenOver, persoonVoorGebruiker, trekToegangIn, wijzigRol, zetModule, zetModuleNiveaus,
  zichtbareModules, type BedrijfsContext, type Gebruiker,
} from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import { bestandVoorDownload } from "../src/kern/bestanden";
import { haalLogboekitem, lijstLogboek, maakLogboekitem } from "../src/kern/logboek";
import { haalDocument, maakDocument } from "../src/kern/documenten";
import { haalPersoon, leesProfiel, maakPersoon, wijzigPersoon, zetPersoonActief } from "../src/kern/bedrijfsprofiel";

const pdf = (t: string) => new TextEncoder().encode(`%PDF-1.4\n${t}\n%%EOF`);

describe.skipIf(!metDatabank)("vereenvoudigd rechtenmodel (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, admin: Gebruiker, jan: Gebruiker, piet: Gebruiker, an: Gebruiker;
  let A: string;
  const ctx = async (g: Gebruiker, b: string): Promise<BedrijfsContext> => (await laadBedrijfsContext(g, b))!;

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-rechten-"));
    zetOpslag(new LokaleOpslag(map));
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    jan = await maakTestAccount(c, "Jan");
    piet = await maakTestAccount(c, "Piet");
    an = await maakTestAccount(c, "An");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(admin, A);
    for (const g of [jan, piet, an]) await kenToegangToe(a, { email: g.email, rol: "gebruiker" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("enkel twee rollen; de eerste gebruiker van een bedrijf moet admin zijn", async () => {
    const a = await ctx(admin, A);
    await expect(kenToegangToe(a, { email: "x@test.kis", naam: "X", rol: "preventiemedewerker" })).rejects.toThrow(/rol/);
    await expect(maakBedrijf(beheerder.id, { naam: "B", beheerder: { email: jan.email, rol: "gebruiker" } })).rejects.toThrow(/admin/);
    await expect(c`update toegang set rol = 'consultant' where bedrijf_id = ${A}`).rejects.toThrow(/toegang_rol_geldig/);
  });

  it("nieuwe gebruiker: standaard alle modules bekijken, niets bewerken", async () => {
    const j = await ctx(jan, A);
    expect(moduleNiveau(j, "logboek")).toBe("zien");
    expect(moduleNiveau(j, "bibliotheek")).toBe("zien");
    expect([...(await zichtbareModules(j))]).toEqual(expect.arrayContaining(["logboek", "bedrijfsprofiel", "bibliotheek"]));
    await expect(maakDocument(j, { titel: "Niet", soort: "andere" }, { naam: "n.pdf", inhoud: pdf("n") })).rejects.toBeInstanceOf(GeenToegang);
  });

  it("niet zichtbaar = ook niet via een link of bestandslink; snelle invoer blijft", async () => {
    const a = await ctx(admin, A);
    const item = await maakLogboekitem(await ctx(piet, A), { titel: "Kabel over de gang" }, [{ naam: "foto.pdf", inhoud: pdf("foto") }]);
    const bijlage = (await haalLogboekitem(a, item.id))!.bijlagen[0].bestandId;
    const doc = await maakDocument(a, { titel: "Brandprocedure", soort: "procedure" }, { naam: "brand.pdf", inhoud: pdf("brand") }, { definitief: true });
    const docBestand = (await haalDocument(a, doc.id))!.versies[0].bestandId;

    // Met standaardniveau ziet Jan alles.
    expect(await haalLogboekitem(await ctx(jan, A), item.id)).not.toBeNull();
    expect(await bestandVoorDownload(await ctx(jan, A), docBestand)).not.toBeNull();

    await zetModuleNiveaus(a, jan.id, { logboek: "geen", bibliotheek: "geen", bedrijfsprofiel: "geen" });
    const j = await ctx(jan, A);
    const zichtbaar = await zichtbareModules(j);
    expect(zichtbaar.has("logboek") || zichtbaar.has("bibliotheek") || zichtbaar.has("bedrijfsprofiel")).toBe(false);
    expect(await haalLogboekitem(j, item.id)).toBeNull();
    expect(await bestandVoorDownload(j, bijlage)).toBeNull();
    expect(await bestandVoorDownload(j, docBestand)).toBeNull();
    await expect(haalDocument(j, doc.id)).rejects.toBeInstanceOf(GeenToegang);
    await expect(leesProfiel(j)).rejects.toBeInstanceOf(GeenToegang);
    // Snelle invoer kan altijd; in de lijst staan dan enkel de eigen items.
    const eigen = await maakLogboekitem(j, { titel: "Eigen melding" });
    expect((await lijstLogboek(j)).map((i) => i.id)).toEqual([eigen.id]);
    expect(await haalLogboekitem(j, eigen.id)).not.toBeNull();
  });

  it("moduleniveaus: enkel admin, enkel modules uit het abonnement, enkel geldige niveaus", async () => {
    const a = await ctx(admin, A);
    await expect(zetModuleNiveaus(await ctx(piet, A), an.id, { logboek: "bewerken" })).rejects.toBeInstanceOf(GeenToegang);
    await expect(zetModuleNiveaus(a, an.id, { agenda: "zien" })).rejects.toThrow(/abonnement/);
    await expect(zetModuleNiveaus(a, an.id, { logboek: "alles" })).rejects.toThrow(/niveau/);
    await expect(c`insert into toegang_module (bedrijf_id, gebruiker_id, module_slug, niveau, gewijzigd_door)
      values (${A}, ${an.id}, 'logboek', 'alles', ${admin.id})`).rejects.toThrow(/toegang_module_niveau_geldig/);
    await zetModule(beheerder.id, A, "agenda", true);
    expect((await instelbareModules(a)).map((m) => m.slug)).toContain("agenda");
    await zetModuleNiveaus(a, an.id, { agenda: "zien" });
    expect(moduleNiveau(await ctx(an, A), "agenda")).toBe("zien");
  });

  it("rechten overnemen van een collega, en het geldt onmiddellijk", async () => {
    const a = await ctx(admin, A);
    await zetModuleNiveaus(a, piet.id, { logboek: "bewerken", bibliotheek: "bewerken", bedrijfsprofiel: "geen" });
    await neemRechtenOver(a, an.id, piet.id);
    const n = await ctx(an, A);
    expect(moduleNiveau(n, "logboek")).toBe("bewerken");
    expect(moduleNiveau(n, "bedrijfsprofiel")).toBe("geen");
    expect((await moduleNiveausVanBedrijf(a)).get(an.id)?.bibliotheek).toBe("bewerken");
    await expect(neemRechtenOver(a, an.id, an.id)).rejects.toBeInstanceOf(KisFout);
  });

  it("wie het logboek bewerkt, ziet geen vertrouwelijke items van anderen; de admin wel", async () => {
    const geheim = await maakLogboekitem(await ctx(jan, A), { titel: "Pesten op de werf", vertrouwelijk: true });
    expect(await haalLogboekitem(await ctx(piet, A), geheim.id)).toBeNull();
    expect(await haalLogboekitem(await ctx(admin, A), geheim.id)).not.toBeNull();
  });

  it("een admin heeft alles; de laatste admin kan niet verdwijnen", async () => {
    const a = await ctx(admin, A);
    const pietToegang = (await lijstToegang(a)).find((t) => t.gebruikerId === piet.id)!;
    await wijzigRol(a, pietToegang.id, "admin");
    const p = await ctx(piet, A);
    expect(moduleNiveau(p, "bedrijfsprofiel")).toBe("bewerken"); // eigen "geen" telt niet voor een admin
    expect(p.rechten).toContain("vertrouwelijk.lezen");
    const eigen = (await lijstToegang(p)).find((t) => t.gebruikerId === piet.id)!;
    await wijzigRol(p, eigen.id, "gebruiker"); // kan: Admin blijft
    const adminToegang = (await lijstToegang(a)).find((t) => t.gebruikerId === admin.id)!;
    await expect(trekToegangIn(a, adminToegang.id)).rejects.toThrow(/laatste admin/);
  });

  it("functie één keer bij de persoon: persoon aanmaken vanuit de gebruiker, zonder dubbel", async () => {
    const a = await ctx(admin, A);
    const id1 = await persoonVoorGebruiker(a, an.id);
    const id2 = await persoonVoorGebruiker(a, an.id);
    expect(id2).toBe(id1);
    const p = await haalPersoon(a, id1);
    expect(p?.gebruikerId).toBe(an.id);
    await wijzigPersoon(a, id1, { voornaam: p!.voornaam, achternaam: p!.achternaam, functie: "Werfleider", gebruikerId: an.id });
    expect((await lijstToegang(a)).find((t) => t.gebruikerId === an.id)?.functie).toBe("Werfleider");
  });

  it("rapporteert aan: geen kring, geen inactieve leidinggevende, leidinggevende blijft actief zolang iemand aan hem rapporteert", async () => {
    const a = await ctx(admin, A);
    const baas = await maakPersoon(a, { voornaam: "Bea", achternaam: "Baas", functie: "Zaakvoerder" });
    const chef = await maakPersoon(a, { voornaam: "Chris", achternaam: "Chef", rapporteertAanId: baas });
    const arbeider = await maakPersoon(a, { voornaam: "Ali", achternaam: "Arbeider", rapporteertAanId: chef });
    expect((await haalPersoon(a, arbeider))?.rapporteertAanId).toBe(chef);
    await expect(wijzigPersoon(a, baas, { voornaam: "Bea", achternaam: "Baas", rapporteertAanId: arbeider })).rejects.toThrow(/zichzelf/);
    await expect(wijzigPersoon(a, chef, { voornaam: "Chris", achternaam: "Chef", rapporteertAanId: chef })).rejects.toThrow(/zichzelf/);
    await expect(zetPersoonActief(a, chef, false)).rejects.toThrow(/rapporteren nog/);
    await wijzigPersoon(a, arbeider, { voornaam: "Ali", achternaam: "Arbeider", rapporteertAanId: baas });
    await zetPersoonActief(a, chef, false);
    await expect(maakPersoon(a, { voornaam: "Nieuw", achternaam: "Iemand", rapporteertAanId: chef })).rejects.toThrow(/niet meer actief/);
    // Een gewone gebruiker met profiel op "bekijken" kan dit niet wijzigen.
    await expect(maakPersoon(await ctx(an, A), { voornaam: "X", achternaam: "Y" })).rejects.toBeInstanceOf(GeenToegang);
  });
});
