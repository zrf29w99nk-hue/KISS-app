/**
 * Stap 7: bedrijfsprofiel deel II (logo, huisstijl, noodgegevens, externe
 * organisaties, beleidsverklaring met ondertekening, nieuwe noodrollen, organigram).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import { kenToegangToe, KisFout, laadBedrijfsContext, maakBedrijf, type BedrijfsContext, type Gebruiker, zetModuleNiveaus } from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import { bestandVoorDownload, verwijderBestand } from "../src/kern/bestanden";
import { bouwOrganigram, isToekenbareRol, normaliseerKleur, controleerLogo, TOEKENBARE_ROLLEN } from "../src/kern/profiel-regels";
import { kenRolToe, maakEenheid, maakPersoon } from "../src/kern/bedrijfsprofiel";
import {
  beeindigExternContact, beeindigExterneOrganisatie, bewaarLogo, leesBeleidsverklaring, leesExterneOrganisaties, leesHuisstijl,
  maakExternContact, maakExterneOrganisatie, nieuweBeleidsverklaring, verwijderLogo, wijzigExterneOrganisatie, wijzigHuisstijlKleur,
  wijzigNoodgegevens,
} from "../src/kern/profiel-deel2";
import { maakVersieDefinitief } from "../src/kern/documenten";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const pdf = (t: string) => new TextEncoder().encode(`%PDF-1.4\n${t}\n%%EOF`);

describe("regels stap 7 zonder databank", () => {
  it("huisstijlkleur", () => {
    expect(normaliseerKleur("#1F6F8B")).toBe("#1f6f8b");
    expect(normaliseerKleur("abc")).toBe("#aabbcc");
    expect(normaliseerKleur("")).toBeNull();
    expect(() => normaliseerKleur("rood")).toThrow(KisFout);
  });

  it("logo: enkel PNG of JPG, max. 2 MB", () => {
    expect(() => controleerLogo("logo.svg", 10)).toThrow(/PNG/);
    expect(() => controleerLogo("logo.png", 3 * 1024 * 1024)).toThrow(/groot/);
    expect(() => controleerLogo("logo.jpeg", 10)).not.toThrow();
  });

  it("noodrollen: interventieploeg opgesplitst, oude rol niet meer toekenbaar", () => {
    expect(isToekenbareRol("interventieploeg")).toBe(false);
    for (const r of ["brandbestrijding", "evacuatie", "coordinator_noodplan", "hulpverlener"]) expect(isToekenbareRol(r)).toBe(true);
    expect(TOEKENBARE_ROLLEN.some((r) => r.code === "interventieploeg")).toBe(false);
  });

  it("organigram uit rapporteert aan", () => {
    const o = bouwOrganigram([
      { id: "z", rapporteertAanId: null },
      { id: "a", rapporteertAanId: "z" },
      { id: "b", rapporteertAanId: "a" },
      { id: "c", rapporteertAanId: "z" },
      { id: "los", rapporteertAanId: null },
      { id: "wees", rapporteertAanId: "onbekend" },
    ]);
    expect(o.bomen.map((b) => b.persoon.id)).toEqual(["z"]);
    expect(o.bomen[0].medewerkers.map((m) => m.persoon.id)).toEqual(["a", "c"]);
    expect(o.bomen[0].medewerkers[0].medewerkers.map((m) => m.persoon.id)).toEqual(["b"]);
    expect(o.nietIngedeeld.map((p) => p.id).sort()).toEqual(["los", "wees"]);
  });
});

describe.skipIf(!metDatabank)("bedrijfsprofiel deel II (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, adminB: Gebruiker, zonderProfiel: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-opslag-"));
    zetOpslag(new LokaleOpslag(map));
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    adminA = await maakTestAccount(c, "AdminA");
    gewoneA = await maakTestAccount(c, "GewoneA");
    zonderProfiel = await maakTestAccount(c, "ZonderProfiel");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "admin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(adminA, A);
    await kenToegangToe(a, { email: gewoneA.email, rol: "gebruiker" });
    await kenToegangToe(a, { email: zonderProfiel.email, rol: "gebruiker" });
    await zetModuleNiveaus(a, zonderProfiel.id, { bedrijfsprofiel: "geen" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("huisstijlkleur: enkel wie het profiel mag wijzigen", async () => {
    await expect(wijzigHuisstijlKleur(await ctx(gewoneA, A), "#123456")).rejects.toThrow();
    await wijzigHuisstijlKleur(await ctx(adminA, A), "#1F6F8B");
    expect((await leesHuisstijl(await ctx(gewoneA, A))).kleur).toBe("#1f6f8b");
    await expect(c`update bedrijf set huisstijl_kleur = 'rood' where id = ${A}`).rejects.toThrow(/huisstijl_kleur/);
  });

  it("logo: PNG/JPG, vervangen bewaart het oude bestand, zichtbaar voor iedereen van het bedrijf, niet voor een ander bedrijf", async () => {
    const a = await ctx(adminA, A);
    await expect(bewaarLogo(a, { naam: "logo.svg", inhoud: new TextEncoder().encode("<svg/>") })).rejects.toThrow(/PNG/);
    await expect(bewaarLogo(a, { naam: "logo.png", inhoud: JPG })).rejects.toThrow(); // inhoud past niet bij extensie
    await expect(bewaarLogo(await ctx(gewoneA, A), { naam: "logo.png", inhoud: PNG })).rejects.toThrow();

    await bewaarLogo(a, { naam: "logo.png", inhoud: PNG });
    const eerste = (await ctx(adminA, A)).bedrijf.logoBestandId!;
    expect(eerste).toBeTruthy();
    // Gewone gebruiker (en zelfs zonder profielrecht) kan het huidige logo openen: het staat in de kopbalk.
    expect(await bestandVoorDownload(await ctx(zonderProfiel, A), eerste)).not.toBeNull();
    // Ander bedrijf niet.
    expect(await bestandVoorDownload(await ctx(adminB, B), eerste)).toBeNull();
    // In gebruik: niet te verwijderen.
    await expect(verwijderBestand(a, eerste)).rejects.toThrow(/gebruikt/);

    await bewaarLogo(a, { naam: "logo2.jpg", inhoud: JPG });
    const tweede = (await ctx(adminA, A)).bedrijf.logoBestandId!;
    expect(tweede).not.toBe(eerste);
    const [oud] = await c`select verwijderd_op from bestand where id = ${eerste}`;
    expect(oud.verwijderd_op).toBeNull(); // oude logo blijft bewaard
    expect(await bestandVoorDownload(await ctx(gewoneA, A), eerste)).toBeNull(); // maar niet meer zichtbaar als logo
    const [{ n }] = await c`select count(*)::int as n from bestand_gebruik where eigenaar_type = 'bedrijf_logo' and beeindigd_op is null and bedrijf_id = ${A}`;
    expect(n).toBe(1);

    // Databank: logo van een ander bedrijf weigeren.
    const [bB] = await c`insert into bestand (bedrijf_id, opslag_sleutel, naam, mime_type, grootte, sha256, opgeladen_door)
      values (${B}, ${"x/" + crypto.randomUUID()}, 'b.png', 'image/png', 3, 'x', ${adminB.id}) returning id`;
    await expect(c`update bedrijf set logo_bestand_id = ${bB.id} where id = ${A}`).rejects.toThrow();

    await verwijderLogo(a);
    expect((await ctx(adminA, A)).bedrijf.logoBestandId).toBeNull();
  });

  it("noodgegevens voor het bedrijf en per vestiging, niet voor een afdeling", async () => {
    const a = await ctx(adminA, A);
    await wijzigNoodgegevens(a, null, { verzamelplaats: "Parking voorzijde", nummers: "Intern: 333" });
    const v = await maakEenheid(a, { soort: "vestiging", naam: "Genk" });
    const af = await maakEenheid(a, { soort: "afdeling", naam: "Werkplaats", bovenliggendeId: v });
    await wijzigNoodgegevens(a, v, { verzamelplaats: "Grasveld achteraan", ehbo: "Koffer aan de receptie" });
    await expect(wijzigNoodgegevens(a, af, { verzamelplaats: "x" })).rejects.toThrow(/vestiging/);
    await expect(wijzigNoodgegevens(await ctx(gewoneA, A), null, { verzamelplaats: "x" })).rejects.toThrow();
    const [b] = await c`select nood_verzamelplaats, nood_nummers from bedrijf where id = ${A}`;
    expect(b).toEqual({ nood_verzamelplaats: "Parking voorzijde", nood_nummers: "Intern: 333" });
    await expect(c`update organisatie_eenheid set nood_ehbo = 'x' where id = ${af}`).rejects.toThrow(/nood_enkel_vestiging/);
  });

  it("noodrollen: nieuwe rollen toekenbaar, interventieploeg niet meer (ook databank)", async () => {
    const a = await ctx(adminA, A);
    const p = await maakPersoon(a, { voornaam: "Els", achternaam: "Peeters" });
    await kenRolToe(a, { persoonId: p, rol: "brandbestrijding" });
    await kenRolToe(a, { persoonId: p, rol: "coordinator_noodplan" });
    await expect(kenRolToe(a, { persoonId: p, rol: "interventieploeg" })).rejects.toThrow(/opgesplitst/);
    await expect(c`insert into roltoewijzing (bedrijf_id, persoon_id, rol, van, aangemaakt_door, gewijzigd_door)
      values (${A}, ${p}, 'interventieploeg', current_date, ${adminA.id}, ${adminA.id})`).rejects.toThrow(/KIS_ROL_VERVALLEN/);
  });

  it("externe organisaties en contacten: historiek via einddatum, strikt per bedrijf", async () => {
    const a = await ctx(adminA, A);
    await expect(maakExterneOrganisatie(a, { soort: "onbekend", naam: "X" })).rejects.toThrow(/soort/);
    await expect(maakExterneOrganisatie(await ctx(gewoneA, A), { soort: "edpbw", naam: "X" })).rejects.toThrow();
    const org = await maakExterneOrganisatie(a, {
      soort: "edpbw", naam: "Dienst Oost", ondernemingsnummer: "0123.456.749", klantnummer: "AF-778", van: "2024-01-01",
    });
    const pa = await maakExternContact(a, { organisatieId: org, naam: "Dr. Janssens", rol: "arbeidsarts", email: "j@dienst.be", van: "2024-01-01" });
    await maakExternContact(a, { organisatieId: org, naam: "Sofie Maes", rol: "preventieadviseur", omschrijving: "ergonomie" });
    await expect(maakExternContact(a, { organisatieId: org, naam: "X", rol: "andere" })).rejects.toThrow(/Omschrijf/);
    await wijzigExterneOrganisatie(a, org, { soort: "edpbw", naam: "Dienst Oost vzw" });

    // Gewone gebruiker ziet de werkgegevens (BESLIST door Rob).
    const zicht = await leesExterneOrganisaties(await ctx(gewoneA, A));
    expect(zicht.map((o) => o.naam)).toEqual(["Dienst Oost vzw"]);
    expect(zicht[0].contacten.map((x) => x.email)).toContain("j@dienst.be");
    // Zonder profielrecht: niets.
    await expect(leesExterneOrganisaties(await ctx(zonderProfiel, A))).rejects.toThrow();
    // Ander bedrijf: niets, en geen contact bij een organisatie van A.
    const b = await ctx(adminB, B);
    expect(await leesExterneOrganisaties(b)).toEqual([]);
    await expect(maakExternContact(b, { organisatieId: org, naam: "Indringer", rol: "contactpersoon" })).rejects.toThrow();

    await beeindigExternContact(a, pa, "2026-06-30");
    await beeindigExterneOrganisatie(a, org, "2026-06-30");
    expect(await leesExterneOrganisaties(a)).toEqual([]);
    const historiek = await leesExterneOrganisaties(a, { metHistoriek: true });
    expect(historiek[0].tot).toBe("2026-06-30");
    expect(historiek[0].contacten.every((x) => x.tot !== null)).toBe(true);
    await expect(maakExternContact(a, { organisatieId: org, naam: "Te laat", rol: "contactpersoon" })).rejects.toThrow(/beëindigd/);
    // Verwijderen kan niet (geen recht voor de app).
    const [{ n }] = await c`select count(*)::int as n from activiteit_log where tabel = 'externe_organisatie' and object_id = ${org}`;
    expect(n).toBeGreaterThanOrEqual(3);
  });

  it("beleidsverklaring: één document met versies, ondertekening, oude versie blijft voor beheerders", async () => {
    const a = await ctx(adminA, A);
    const g = await ctx(gewoneA, A);
    const p = await maakPersoon(a, { voornaam: "Jan", achternaam: "Zaakvoerder" });
    const pB = await maakPersoon(await ctx(adminB, B), { voornaam: "Vreemd", achternaam: "B" });
    expect(await leesBeleidsverklaring(a)).toBeNull();
    await expect(nieuweBeleidsverklaring(g, { naam: "bv.pdf", inhoud: pdf("v1") })).rejects.toThrow();
    await expect(nieuweBeleidsverklaring(a, { naam: "bv.pdf", inhoud: pdf("v1") }, { ondertekendOp: "2999-01-01" })).rejects.toThrow(/toekomst/);
    await expect(nieuweBeleidsverklaring(a, { naam: "bv.pdf", inhoud: pdf("v1") }, { ondertekendDoorId: pB, definitief: true })).rejects.toThrow(/bedrijf/);

    await nieuweBeleidsverklaring(a, { naam: "bv-2025.pdf", inhoud: pdf("v1") }, { definitief: true, ondertekendDoorId: p, ondertekendOp: "2025-01-15" });
    // Tweede versie als concept, ondertekening bij het definitief maken.
    await nieuweBeleidsverklaring(a, { naam: "bv-2026.pdf", inhoud: pdf("v2") }, { wijziging: "Nieuwe doelstellingen" });
    let bv = await leesBeleidsverklaring(a);
    expect(bv?.soort).toBe("beleidsverklaring");
    expect(bv?.hoofdstuk).toBe("bedrijfsprofiel");
    expect(bv?.versies.map((v) => [v.versienummer, v.status])).toEqual([[2, "concept"], [1, "definitief"]]);
    expect(bv?.versies[1].ondertekendDoorNaam).toBe("Jan Zaakvoerder");
    await maakVersieDefinitief(a, bv!.versies[0].id, { ondertekendDoorId: p, ondertekendOp: "2026-12-01" });

    bv = await leesBeleidsverklaring(a);
    expect(bv?.geldendeVersie).toBe(2);
    expect(bv?.versies[0].ondertekendOp).toBe("2026-12-01");
    // Één document, geen tweede.
    const [{ n }] = await c`select count(*)::int as n from document where bedrijf_id = ${A} and soort = 'beleidsverklaring'`;
    expect(n).toBe(1);
    // Gewone gebruiker: enkel de geldende versie.
    expect((await leesBeleidsverklaring(g))?.versies.map((v) => v.versienummer)).toEqual([2]);
    // Definitieve versie: ondertekening onveranderlijk.
    await expect(c`update document_versie set ondertekend_op = '2026-01-01' where id = ${bv!.versies[0].id}`).rejects.toThrow(/KIS_VERSIE_VASTGESTELD/);
  });
});
