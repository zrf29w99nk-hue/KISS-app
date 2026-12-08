/**
 * Stap 5: bedrijfsprofiel deel I en logboekcategorieën per bedrijf.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import { kenToegangToe, laadBedrijfsContext, maakBedrijf, type BedrijfsContext, type Gebruiker } from "../src/kern/toegang";
import {
  categorieCode, isActieveToewijzing, normaliseerNace, normaliseerOndernemingsnummer, toonOndernemingsnummer,
} from "../src/kern/profiel-regels";
import {
  beeindigNace, beeindigRol, eenheidBoom, haalPersoon, hefEenheidOp, kenRolToe, leesProfiel, maakEenheid, maakHoofdactiviteit,
  maakPersoon, voegNaceToe, wijzigEenheid, wijzigIdentiteit, wijzigPersoon, zetPersoonActief,
} from "../src/kern/bedrijfsprofiel";
import {
  categorieenVan, hernoemCategorie, verplaatsCategorie, voegCategorieToe, zetCategorieActief,
} from "../src/kern/logboek-categorieen";
import { haalLogboekitem, maakLogboekitem, wijzigLogboekitem } from "../src/kern/logboek";
import { KisFout } from "../src/kern/fouten";
import { heeftRecht, ROLLEN } from "../src/kern/rechten";

/* ------------------------------------------------------------------ */

describe("profielregels zonder databank", () => {
  it("ondernemingsnummer: vorm en controlegetal", () => {
    // 0123456749: 97 - (01234567 % 97) = 49
    expect(normaliseerOndernemingsnummer("BE 0123.456.749")).toBe("0123456749");
    expect(normaliseerOndernemingsnummer("123456749")).toBe("0123456749");
    expect(normaliseerOndernemingsnummer("")).toBeNull();
    expect(() => normaliseerOndernemingsnummer("0123.456.748")).toThrow(KisFout);
    expect(() => normaliseerOndernemingsnummer("2123456749")).toThrow(KisFout);
    expect(toonOndernemingsnummer("0123456749")).toBe("0123.456.749");
  });

  it("NACE-code: enkel de vorm", () => {
    expect(normaliseerNace("43210")).toBe("43.210");
    expect(normaliseerNace("43.21")).toBe("43.21");
    expect(normaliseerNace("43")).toBe("43");
    expect(() => normaliseerNace("4")).toThrow(KisFout);
    expect(() => normaliseerNace("43.2100")).toThrow(KisFout);
  });

  it("code voor een nieuwe categorie", () => {
    expect(categorieCode("Milieu & afval", [])).toBe("milieu_afval");
    expect(categorieCode("Één", [])).toBe("een");
    expect(categorieCode("Vraag", ["vraag"])).toBe("vraag_2");
  });

  it("actieve toewijzing op een datum", () => {
    expect(isActieveToewijzing({ van: "2026-01-01", tot: null }, "2026-06-01")).toBe(true);
    expect(isActieveToewijzing({ van: "2026-01-01", tot: "2026-05-31" }, "2026-06-01")).toBe(false);
    expect(isActieveToewijzing({ van: "2026-07-01", tot: null }, "2026-06-01")).toBe(false);
  });

  it("iedereen mag het profiel bekijken; enkel beheerders wijzigen", () => {
    for (const rol of ROLLEN) {
      expect(heeftRecht(rol, "bedrijfsprofiel.lezen")).toBe(true);
      expect(heeftRecht(rol, "bedrijf.instellingen")).toBe(rol === "bedrijfsadmin" || rol === "consultant");
      expect(heeftRecht(rol, "logboek.categorieen")).toBe(rol === "bedrijfsadmin" || rol === "consultant");
    }
  });

  it("boom van eenheden: vestigingen bovenaan, afdelingen eronder", () => {
    const boom = eenheidBoom([
      { id: "a", bovenliggendeId: "v", soort: "afdeling", naam: "Werkplaats" },
      { id: "v", bovenliggendeId: null, soort: "vestiging", naam: "Genk" },
      { id: "b", bovenliggendeId: "a", soort: "afdeling", naam: "Lasatelier" },
      { id: "c", bovenliggendeId: null, soort: "afdeling", naam: "Administratie" },
    ]);
    expect(boom.map((x) => `${x.diepte}:${x.eenheid.naam}`)).toEqual(["0:Genk", "1:Werkplaats", "2:Lasatelier", "0:Administratie"]);
  });
});

/* ------------------------------------------------------------------ */

describe.skipIf(!metDatabank)("bedrijfsprofiel en categorieën (databank)", () => {
  let c: postgres.Sql;
  let beheerder: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, prevA: Gebruiker, adminB: Gebruiker;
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
    gewoneA = await maakTestAccount(c, "GewoneA");
    prevA = await maakTestAccount(c, "PrevA");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "bedrijfsadmin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "bedrijfsadmin" } })).bedrijfId;
    const a = await ctx(adminA, A);
    await kenToegangToe(a, { email: gewoneA.email, rol: "gebruiker" });
    await kenToegangToe(a, { email: prevA.email, rol: "preventiemedewerker" });
  });

  afterAll(async () => { await c?.end(); await sluitDb(); });

  /* ---------- Identiteit ---------- */

  it("identiteit: enkel beheerders wijzigen, het activiteitenlog bewaart oud en nieuw", async () => {
    await expect(wijzigIdentiteit(await ctx(gewoneA, A), { naam: "Nep" })).rejects.toThrow(/bedrijfsadmin/);
    await wijzigIdentiteit(await ctx(adminA, A), {
      naam: "Bedrijf A", vennootschapsvorm: "BV", ondernemingsnummer: "0123.456.749", adresGemeente: "Sint-Truiden",
      website: "www.voorbeeld.be", email: "Info@Voorbeeld.be",
    });
    const p = await leesProfiel(await ctx(gewoneA, A));
    expect(p.bedrijf).toMatchObject({ vennootschapsvorm: "BV", ondernemingsnummer: "0123456749", website: "https://www.voorbeeld.be", email: "info@voorbeeld.be" });
    const [log] = await c`select wijzigingen from activiteit_log where tabel = 'bedrijf' and object_id = ${A} and handeling = 'gewijzigd' order by id desc limit 1`;
    expect(log.wijzigingen.ondernemingsnummer).toEqual({ oud: null, nieuw: "0123456749" });
    await expect(wijzigIdentiteit(await ctx(adminA, A), { naam: "Bedrijf A", ondernemingsnummer: "0123456748" })).rejects.toThrow(/controlegetal/);
  });

  /* ---------- NACE ---------- */

  it("NACE-codes: meerdere, één hoofdactiviteit, beëindigen in plaats van verwijderen", async () => {
    const a = await ctx(adminA, A);
    await voegNaceToe(a, { code: "43210", omschrijving: "Elektrotechnische installatiewerken", hoofdactiviteit: true });
    await voegNaceToe(a, { code: "43.221", hoofdactiviteit: true });
    await expect(voegNaceToe(a, { code: "43221" })).rejects.toThrow(/al in het profiel/);
    let p = await leesProfiel(a);
    expect(p.nace.map((n) => [n.code, n.hoofdactiviteit])).toEqual([["43.221", true], ["43.210", false]]);
    await maakHoofdactiviteit(a, p.nace[1].id);
    await beeindigNace(a, p.nace[0].id);
    p = await leesProfiel(a);
    expect(p.nace.map((n) => [n.code, n.hoofdactiviteit])).toEqual([["43.210", true]]);
    const [{ n }] = await c`select count(*)::int as n from bedrijf_nace where bedrijf_id = ${A}`;
    expect(n).toBe(2); // beëindigde code blijft bewaard
    // De app kan niets verwijderen (geen verwijderrecht voor kis_app).
    await expect(c.begin(async (tx) => {
      await tx`select set_config('kis.bedrijf_id', ${A}, true)`;
      await tx`set local role kis_app`;
      await tx`delete from bedrijf_nace`;
    })).rejects.toThrow();
  });

  /* ---------- Eenheden ---------- */

  it("vestigingen en afdelingen: expliciete boom, geen kring, opheffen enkel zonder actieve onderdelen", async () => {
    const a = await ctx(adminA, A);
    const genk = await maakEenheid(a, { soort: "vestiging", naam: "Genk", adresGemeente: "Genk" });
    const werkplaats = await maakEenheid(a, { soort: "afdeling", naam: "Werkplaats", bovenliggendeId: genk });
    const las = await maakEenheid(a, { soort: "afdeling", naam: "Lasatelier", bovenliggendeId: werkplaats });
    await expect(maakEenheid(a, { soort: "vestiging", naam: "X", bovenliggendeId: genk })).rejects.toThrow(/vestiging hangt niet/);
    await expect(maakEenheid(a, { soort: "vestiging", naam: "genk" })).rejects.toThrow(/al een actieve/);
    await expect(wijzigEenheid(a, werkplaats, { naam: "Werkplaats", bovenliggendeId: las })).rejects.toThrow(/onder zichzelf/);
    await expect(hefEenheidOp(a, werkplaats)).rejects.toThrow(/onderliggende afdelingen/);
    await hefEenheidOp(a, las);
    await hefEenheidOp(a, werkplaats);
    await expect(maakEenheid(a, { soort: "afdeling", naam: "Y", bovenliggendeId: werkplaats })).rejects.toThrow(/opgeheven/);
    await hefEenheidOp(a, werkplaats, false); // heropenen
    // Eenheid van een ander bedrijf als bovenliggende: de databank weigert.
    const b = await ctx(adminB, B);
    await expect(maakEenheid(b, { soort: "afdeling", naam: "Inbraak", bovenliggendeId: genk })).rejects.toThrow();
    expect((await leesProfiel(b)).eenheden).toHaveLength(0);
  });

  /* ---------- Personen en rollen ---------- */

  it("één persoon met drie rollen: één keer ingevoerd, verschijnt in drie overzichten", async () => {
    const a = await ctx(adminA, A);
    const p = await leesProfiel(a);
    const genk = p.eenheden.find((e) => e.naam === "Genk")!;
    const jan = await maakPersoon(a, { voornaam: "Jan", achternaam: "Peeters", functie: "Werkleider", gebruikerId: prevA.id });
    await kenRolToe(a, { persoonId: jan, rol: "zaakvoerder" });
    await kenRolToe(a, { persoonId: jan, rol: "interne_preventieadviseur" });
    await kenRolToe(a, { persoonId: jan, rol: "hulpverlener", eenheidId: genk.id });
    await expect(kenRolToe(a, { persoonId: jan, rol: "zaakvoerder" })).rejects.toThrow(/al/);
    await expect(kenRolToe(a, { persoonId: jan, rol: "andere" })).rejects.toThrow(/Omschrijf/);

    const lezer = await leesProfiel(await ctx(gewoneA, A)); // gewone gebruiker mag bekijken
    const vanJan = lezer.toewijzingen.filter((t) => t.persoonId === jan);
    expect(vanJan.map((t) => t.rol).sort()).toEqual(["hulpverlener", "interne_preventieadviseur", "zaakvoerder"]);
    expect(lezer.personen.filter((x) => x.voornaam === "Jan")).toHaveLength(1);
    expect(vanJan.find((t) => t.rol === "hulpverlener")?.eenheidId).toBe(genk.id);

    // Naam corrigeren: alle overzichten tonen meteen de nieuwe naam (geen kopieën).
    await wijzigPersoon(a, jan, { voornaam: "Jan", achternaam: "Peeters-Claes", functie: "Werkleider", gebruikerId: prevA.id });
    const na = await leesProfiel(a);
    expect(new Set(na.toewijzingen.filter((t) => t.persoonId === jan).map((t) => t.persoonNaam))).toEqual(new Set(["Jan Peeters-Claes"]));

    // Gewone gebruiker kan niets wijzigen.
    await expect(kenRolToe(await ctx(gewoneA, A), { persoonId: jan, rol: "vertrouwenspersoon" })).rejects.toThrow(/bedrijfsadmin/);
  });

  it("rollen beëindigen bewaart de historiek; niet-actief pas zonder lopende rollen", async () => {
    const a = await ctx(adminA, A);
    const piet = await maakPersoon(a, { voornaam: "Piet", achternaam: "Janssens" });
    await kenRolToe(a, { persoonId: piet, rol: "leidinggevende", van: "2025-01-01" });
    await expect(zetPersoonActief(a, piet, false)).rejects.toThrow(/lopende rollen/);
    const [rol] = (await haalPersoon(a, piet))!.toewijzingen;
    await expect(beeindigRol(a, rol.id, "2024-12-31")).rejects.toThrow(/vóór de begindatum/);
    await beeindigRol(a, rol.id, "2025-12-31");
    await zetPersoonActief(a, piet, false);
    const detail = await haalPersoon(a, piet);
    expect(detail?.inactiefOp).not.toBeNull();
    expect(detail?.toewijzingen).toEqual([expect.objectContaining({ rol: "leidinggevende", van: "2025-01-01", tot: "2025-12-31" })]);
    await expect(kenRolToe(a, { persoonId: piet, rol: "contactpersoon" })).rejects.toThrow(/niet meer actief/);
    expect((await leesProfiel(a)).toewijzingen.some((t) => t.persoonId === piet)).toBe(false);
  });

  it("account koppelen: enkel iemand met toegang tot dit bedrijf, en maximaal één persoon per account", async () => {
    const a = await ctx(adminA, A);
    await expect(maakPersoon(a, { voornaam: "X", achternaam: "Y", gebruikerId: adminB.id })).rejects.toThrow(/geen toegang/);
    await expect(maakPersoon(a, { voornaam: "Dubbel", achternaam: "Account", gebruikerId: prevA.id })).rejects.toThrow(/al aan een andere persoon/);
  });

  it("strikte scheiding: personen en rollen van A zijn onzichtbaar in B", async () => {
    const b = await ctx(adminB, B);
    const p = await leesProfiel(b);
    expect(p.personen).toHaveLength(0);
    expect(p.toewijzingen).toHaveLength(0);
    const [jan] = (await leesProfiel(await ctx(adminA, A))).personen;
    expect(await haalPersoon(b, jan.id)).toBeNull();
    await expect(kenRolToe(b, { persoonId: jan.id, rol: "zaakvoerder" })).rejects.toThrow();
  });

  it("nieuwe tabellen staan in het activiteitenlog", async () => {
    const r = await c`select distinct tabel from activiteit_log where bedrijf_id = ${A}`;
    const tabellen = r.map((x) => x.tabel);
    for (const t of ["bedrijf_nace", "organisatie_eenheid", "persoon", "roltoewijzing", "logboek_categorie"]) expect(tabellen).toContain(t);
  });

  /* ---------- Logboekcategorieën ---------- */

  it("elk bedrijf start met de standaardlijst", async () => {
    const lijst = await categorieenVan(await ctx(gewoneA, A));
    expect(lijst.map((x) => x.code)).toEqual(["vaststelling", "suggestie", "incident", "melding", "vraag", "agendapunt", "andere"]);
    expect(lijst.every((x) => x.actief && x.standaard)).toBe(true);
  });

  it("categoriebeheer: enkel bedrijfsadmin (en consultant); per bedrijf gescheiden", async () => {
    await expect(voegCategorieToe(await ctx(gewoneA, A), "Milieu")).rejects.toThrow();
    await expect(voegCategorieToe(await ctx(prevA, A), "Milieu")).rejects.toThrow();
    const code = await voegCategorieToe(await ctx(adminA, A), "Milieu");
    expect(code).toBe("milieu");
    await expect(voegCategorieToe(await ctx(adminA, A), "milieu")).rejects.toThrow(/al een categorie/);
    expect((await categorieenVan(await ctx(adminB, B))).some((x) => x.code === "milieu")).toBe(false);
    // Bedrijf B kan de categorie van A niet gebruiken.
    await expect(maakLogboekitem(await ctx(adminB, B), { titel: "x", categorie: "milieu" })).rejects.toThrow(/categorie/);
  });

  it("uitgeschakelde categorie: niet meer te kiezen, bestaande items behouden ze", async () => {
    const prev = await ctx(prevA, A);
    const admin = await ctx(adminA, A);
    const item = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Afval naast container", categorie: "milieu" });
    await zetCategorieActief(admin, "milieu", false);
    await expect(maakLogboekitem(await ctx(gewoneA, A), { titel: "Nieuw", categorie: "milieu" })).rejects.toThrow(/uitgeschakeld/);
    // Het bestaande item behoudt de categorie, ook bij een andere wijziging.
    await wijzigLogboekitem(prev, item.id, { titel: "Afval naast container (B-blok)", categorie: "milieu" });
    expect((await haalLogboekitem(prev, item.id))?.categorie).toBe("milieu");
    // Een categorie kan niet verwijderd worden.
    await expect(c.begin(async (tx) => {
      await tx`select set_config('kis.bedrijf_id', ${A}, true)`;
      await tx`set local role kis_app`;
      await tx`delete from logboek_categorie where code = 'milieu'`;
    })).rejects.toThrow();
    await zetCategorieActief(admin, "milieu", true);
  });

  it("hernoemen en volgorde wijzigen; de code blijft", async () => {
    const prev = await ctx(adminA, A);
    await hernoemCategorie(prev, "suggestie", "Idee of suggestie");
    await verplaatsCategorie(prev, "suggestie", "op");
    const lijst = await categorieenVan(prev);
    expect(lijst[0]).toMatchObject({ code: "suggestie", naam: "Idee of suggestie" });
    expect(lijst[1].code).toBe("vaststelling");
    await expect(c`update logboek_categorie set code = 'x' where bedrijf_id = ${A} and code = 'vraag'`).rejects.toThrow(/code/);
  });
});
