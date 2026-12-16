/**
 * Stap 8: acties, GPP en JAP, Mijn taken, logboek naar actie.
 * Toets uit het fundament: een actie in GPP én JAP bestaat één keer; een
 * deadlinewijziging is overal tegelijk zichtbaar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import {
  GeenToegang, kenToegangToe, KisFout, laadBedrijfsContext, maakBedrijf, moduleBeschikbaar, type BedrijfsContext, type Gebruiker,
  zetModuleNiveaus,
} from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import { berekenRechten } from "../src/kern/rechten";
import { bestandVoorDownload } from "../src/kern/bestanden";
import { maakEenheid, maakPersoon, zetPersoonActief } from "../src/kern/bedrijfsprofiel";
import { haalLogboekitem, maakLogboekitem } from "../src/kern/logboek";
import { archiveer, historiekVan, verwijderLogboekitem } from "../src/kern/logboek-verwerking";
import {
  actiesVanLogboekitem, actiesVanPersoon, haalActie, haalUitPlan, koppelLogboekAanActie, lijstActies, maakActie, maakActieUitLogboek,
  evalueerActie, maakVervolgactie, mijnTaken, neemOpInPlan, ontkoppelLogboekVanActie, schrapActie, voegActieBijlagenToe, volgActieOp, werkPlanningBij, wijzigActie, wisActie,
} from "../src/kern/acties";
import { actualiseerGpp, haalPlan, haalVaststelling, lijstPlannen, maakPlan, neemOverUitVorigPlan, stelPlanVast, wijzigPlan } from "../src/kern/plannen";
import { domeinenVan, voegDomeinToe, zetDomeinActief } from "../src/kern/actie-domeinen";
import { maakDocument } from "../src/kern/documenten";
import { maakExterneOrganisatie } from "../src/kern/profiel-deel2";
import { wijzigKenmerken } from "../src/kern/bedrijfsprofiel";
import { documentenVanActie, koppelDocumentAanActie, ontkoppelDocumentVanActie } from "../src/kern/acties";
import {
  achterstallig, actieNummer, controleerActie, leesVerantwoordelijke, standaardGeplandJaar, voortgangCirkel, controleerPlan, controleerVoortgang, deadlineVerstreken, leesActieNummer, planningOnvolledig, planNaam,
  planStatus, planVerschil, vandaagInBelgie, type Momentopname,
} from "../src/kern/actie-regels";

const pdf = (t: string) => new TextEncoder().encode(`%PDF-1.4\n${t}\n%%EOF`);

describe("regels stap 8 zonder databank", () => {
  it("nummer, planNaam en lezen van een nummer", () => {
    expect(actieNummer({ jaar: 2026, volgnummer: 7 })).toBe("ACT-2026-0007");
    expect(leesActieNummer(" act-2026-7 ")).toEqual({ jaar: 2026, volgnummer: 7 });
    expect(leesActieNummer("LB-2026-0001")).toBeNull();
    expect(planNaam({ soort: "gpp", beginjaar: 2026, eindjaar: 2030 })).toBe("GPP 2026–2030");
    expect(planNaam({ soort: "jap", beginjaar: 2027, eindjaar: 2027 })).toBe("JAP 2027");
  });

  it("enkel de titel is verplicht", () => {
    expect(() => controleerActie({ titel: "  " })).toThrow(KisFout);
    const g = controleerActie({ titel: " Trapleuning  plaatsen " });
    expect(g).toMatchObject({ titel: "Trapleuning plaatsen", verantwoordelijkeId: null, deadline: null, prioriteit: null });
    expect(() => controleerActie({ titel: "x", prioriteit: "dringend" })).toThrow(/prioriteit/);
    expect(() => controleerActie({ titel: "x", deadline: "31/12/2026" })).toThrow(/datum/);
    expect(() => controleerVoortgang("120")).toThrow();
    expect(controleerVoortgang("40%")).toBe(40);
  });

  it("planning onvolledig en verstreken", () => {
    expect(planningOnvolledig({ status: "open", verantwoordelijkeId: null, deadline: "2026-12-31" })).toBe(true);
    expect(planningOnvolledig({ status: "open", verantwoordelijkeId: "x", deadline: "2026-12-31" })).toBe(false);
    expect(planningOnvolledig({ status: "uitgevoerd", verantwoordelijkeId: null, deadline: null })).toBe(false);
    expect(deadlineVerstreken({ status: "open", deadline: "2026-01-01" }, "2026-01-02")).toBe(true);
    expect(deadlineVerstreken({ status: "uitgevoerd", deadline: "2026-01-01" }, "2026-01-02")).toBe(false);
  });

  it("achterstallig: lopend en de oorspronkelijke of huidige deadline is verstreken", () => {
    expect(achterstallig({ status: "open", eersteDeadline: "2026-03-31", deadline: "2026-12-31" }, "2026-06-01")).toBe(true);
    expect(achterstallig({ status: "in_uitvoering", eersteDeadline: null, deadline: "2026-03-31" }, "2026-06-01")).toBe(true);
    expect(achterstallig({ status: "open", eersteDeadline: "2026-09-30", deadline: "2026-09-30" }, "2026-06-01")).toBe(false);
    expect(achterstallig({ status: "uitgevoerd", eersteDeadline: "2026-03-31", deadline: "2026-03-31" }, "2026-06-01")).toBe(false);
    expect(achterstallig({ status: "open", eersteDeadline: null, deadline: null }, "2026-06-01")).toBe(false);
  });

  it("aanvullingen auditwerkboek: gepland jaar, verantwoordelijke, cirkeltjes", () => {
    expect(standaardGeplandJaar("hoog", 2026)).toBe(2026);
    expect(standaardGeplandJaar("middel", 2026)).toBe(2028);
    expect(standaardGeplandJaar("laag", 2026)).toBe(2030);
    expect(standaardGeplandJaar(null, 2026)).toBeNull();
    expect(leesVerantwoordelijke("f:werkgever")).toMatchObject({ verantwoordelijkeFunctie: "werkgever", verantwoordelijkeId: null });
    expect(() => leesVerantwoordelijke("f:onbestaand")).toThrow(/functie/);
    expect(() => leesVerantwoordelijke("q:x")).toThrow(/verantwoordelijke/);
    expect(leesVerantwoordelijke("")).toMatchObject({ verantwoordelijkeId: null, verantwoordelijkeFunctie: null });
    expect([0, 20, 50, 75, 100].map((v) => voortgangCirkel(v).teken).join("")).toBe("○◔◑◕●");
    expect(voortgangCirkel(40, "geschrapt").stap).toBe("geschrapt");
    expect(achterstallig({ status: "open", eersteDeadline: null, deadline: null, geplandJaar: 2025 }, "2026-06-01")).toBe(true);
    expect(planningOnvolledig({ status: "open", verantwoordelijkeFunctie: "werkgever", deadline: null, geplandJaar: 2027 })).toBe(false);
  });

  it("plan: GPP altijd 5 jaar, JAP één jaar, standaardtitel", () => {
    expect(controleerPlan({ soort: "gpp", beginjaar: 2026, eindjaar: 2030 })).toMatchObject({ titel: "GPP 2026–2030" });
    expect(controleerPlan({ soort: "gpp", beginjaar: 2026, eindjaar: 2040 })).toMatchObject({ eindjaar: 2030 });
    expect(controleerPlan({ soort: "jap", beginjaar: 2026, eindjaar: 2030 })).toMatchObject({ eindjaar: 2026, titel: "JAP 2026" });
    expect(() => controleerPlan({ soort: "gpp", beginjaar: 1990 })).toThrow(/beginjaar/);
    expect(() => controleerPlan({ soort: "xyz", beginjaar: 2026 })).toThrow(/GPP of JAP/);
  });

  it("planstatus: concept zonder vaststelling; opvolging is geen planwijziging", () => {
    const a = { id: "1", nummer: "ACT-2026-0001", titel: "T", verantwoordelijke_id: null, verantwoordelijke: null, deadline: "2026-03-31",
      prioriteit: null, status: "open", voortgang: 0, domein: null, eenheid: null };
    const m = (acties: typeof a[]): Momentopname => ({ plan: { soort: "jap", titel: "JAP 2026", inleiding: null, beginjaar: 2026, eindjaar: 2026 }, acties });
    expect(planStatus(null, m([a]))).toBe("concept");
    expect(planStatus(m([a]), m([{ ...a, voortgang: 50, status: "in_uitvoering" }]))).toBe("vastgesteld");
    expect(planStatus(m([a]), m([{ ...a, deadline: "2026-06-30" }]))).toBe("gewijzigd");
    const v = planVerschil(m([a]), m([{ ...a, id: "2", nummer: "ACT-2026-0002" }]));
    expect(v.toegevoegd.map((x) => x.id)).toEqual(["2"]);
    expect(v.weggehaald.map((x) => x.id)).toEqual(["1"]);
  });

  it("rechten: module gpp-jap en Mijn taken", () => {
    expect(berekenRechten("gebruiker", {})).toEqual(expect.arrayContaining(["acties.lezen", "taken.eigen"]));
    expect(berekenRechten("gebruiker", {})).not.toContain("acties.beheren");
    expect(berekenRechten("gebruiker", { "gpp-jap": "geen" })).not.toContain("acties.lezen");
    expect(berekenRechten("gebruiker", { "gpp-jap": "geen" })).toContain("taken.eigen");
    expect(berekenRechten("gebruiker", { "gpp-jap": "bewerken" })).toContain("acties.beheren");
    expect(berekenRechten("gebruiker", { "gpp-jap": "bewerken" })).not.toContain("acties.instellingen");
    expect(berekenRechten("admin", {})).toContain("acties.instellingen");
  });
});

describe.skipIf(!metDatabank)("acties, GPP en JAP (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, admin: Gebruiker, bewerker: Gebruiker, kijker: Gebruiker, uitvoerder: Gebruiker, buitenstaander: Gebruiker, adminB: Gebruiker;
  let A: string, B: string;
  let pUitvoerder: string, pAnder: string, vestiging: string;

  async function ctx(g: Gebruiker, bedrijfId = A): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-opslag-"));
    zetOpslag(new LokaleOpslag(map));
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    bewerker = await maakTestAccount(c, "Bewerker");
    kijker = await maakTestAccount(c, "Kijker");
    uitvoerder = await maakTestAccount(c, "Uitvoerder");
    buitenstaander = await maakTestAccount(c, "Buitenstaander");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(admin);
    for (const g of [bewerker, kijker, uitvoerder, buitenstaander]) await kenToegangToe(a, { email: g.email, rol: "gebruiker" });
    await zetModuleNiveaus(a, bewerker.id, { "gpp-jap": "bewerken", logboek: "bewerken" });
    await zetModuleNiveaus(a, uitvoerder.id, { "gpp-jap": "geen", logboek: "geen" });
    await zetModuleNiveaus(a, buitenstaander.id, { "gpp-jap": "geen" });
    pUitvoerder = await maakPersoon(a, { voornaam: "Ulla", achternaam: "Uitvoerder", gebruikerId: uitvoerder.id });
    pAnder = await maakPersoon(a, { voornaam: "Piet", achternaam: "Zonderaccount" });
    vestiging = await maakEenheid(a, { soort: "vestiging", naam: "Hoofdzetel" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("module staat als basismodule aan; domeinen krijgen een basislijst", async () => {
    expect(await moduleBeschikbaar(await ctx(kijker), "gpp-jap")).toBe(true);
    const d = await domeinenVan(await ctx(kijker));
    expect(d.map((x) => x.code)).toEqual(expect.arrayContaining(["veiligheid", "psychosociaal", "andere"]));
  });

  it("aanmaken: enkel met bewerken; titel volstaat; nummer ACT-jaar-volgnr; kijker ziet, kan niet wijzigen", async () => {
    await expect(maakActie(await ctx(kijker), { titel: "x" })).rejects.toBeInstanceOf(GeenToegang);
    const r = await maakActie(await ctx(bewerker), { titel: "Trapleuning plaatsen" });
    expect(r.nummer).toMatch(/^ACT-\d{4}-0001$/);
    const lijst = await lijstActies(await ctx(kijker));
    expect(lijst.map((x) => x.nummer)).toContain(r.nummer);
    expect(lijst.find((x) => x.id === r.id)?.onvolledig).toBe(true);
    await expect(wijzigActie(await ctx(kijker), r.id, { titel: "y" })).rejects.toBeInstanceOf(GeenToegang);
    await expect(lijstActies(await ctx(buitenstaander))).rejects.toBeInstanceOf(GeenToegang);
    expect(await haalActie(await ctx(buitenstaander), r.id)).toBeNull();
  });

  it("één actie in GPP én JAP: een deadlinewijziging is overal tegelijk zichtbaar", async () => {
    const b = await ctx(bewerker);
    const gpp = await maakPlan(b, { soort: "gpp", beginjaar: 2026, eindjaar: 2030 });
    const jap = await maakPlan(b, { soort: "jap", beginjaar: 2026, gppId: gpp.id });
    const r = await maakActie(b, { titel: "Brandblussers keuren", verantwoordelijkeId: pUitvoerder, deadline: "2026-03-31" }, { planIds: [gpp.id, jap.id] });
    expect(await c`select count(*)::int as n from actie where id = ${r.id}`).toEqual([{ n: 1 }]);

    await werkPlanningBij(b, r.id, { verantwoordelijkeId: pUitvoerder, deadline: "2026-06-30", voortgang: "20" });
    const inGpp = (await haalPlan(b, gpp.id))!.acties.find((x) => x.id === r.id)!;
    const inJap = (await haalPlan(b, jap.id))!.acties.find((x) => x.id === r.id)!;
    const inLijst = (await lijstActies(b)).find((x) => x.id === r.id)!;
    const inTaken = (await mijnTaken(await ctx(uitvoerder))).taken.find((x) => x.id === r.id)!;
    for (const x of [inGpp, inJap, inLijst, inTaken]) {
      expect(x.deadline).toBe("2026-06-30");
      expect(x.voortgang).toBe(20);
      expect(x.status).toBe("in_uitvoering");
      expect(x.eersteDeadline).toBe("2026-03-31");
    }
    expect(inLijst.plannen).toBe("JAP 2026, GPP 2026–2030");
    const detail = (await haalActie(b, r.id))!;
    const w = detail.historiek.find((h) => h.soort === "gewijzigd")!.gegevens as { wijzigingen: { veld: string; oud: unknown; nieuw: unknown }[] };
    expect(w.wijzigingen).toEqual(expect.arrayContaining([{ veld: "deadline", oud: "2026-03-31", nieuw: "2026-06-30" }]));
  });

  it("plannen: één GPP per periode, één JAP per jaar, JAP binnen het GPP", async () => {
    const b = await ctx(bewerker);
    await expect(maakPlan(b, { soort: "gpp", beginjaar: 2028, eindjaar: 2032 })).rejects.toThrow(/al een globaal preventieplan/);
    await expect(maakPlan(b, { soort: "jap", beginjaar: 2026 })).rejects.toThrow(/al een jaaractieplan/);
    const gpp = (await lijstPlannen(b)).find((p) => p.soort === "gpp")!;
    await expect(maakPlan(b, { soort: "jap", beginjaar: 2035, gppId: gpp.id })).rejects.toThrow(/buiten de periode/);
    // GPP inkorten zodat het JAP 2026 erbuiten valt: geweigerd.
    await expect(wijzigPlan(b, gpp.id, { beginjaar: 2027, eindjaar: 2030 })).rejects.toThrow(/buiten de periode/);
    await expect(maakPlan(await ctx(kijker), { soort: "jap", beginjaar: 2027 })).rejects.toBeInstanceOf(GeenToegang);
  });

  it("vaststellen: concept tot vaststelling, vaste momentopname, wijziging na vaststelling zichtbaar, opvolging telt niet", async () => {
    const b = await ctx(bewerker);
    const jap = (await lijstPlannen(b)).find((p) => p.soort === "jap")!;
    expect(jap.status).toBe("concept");
    await expect(stelPlanVast(await ctx(kijker), jap.id, { vastgesteldOp: "2026-01-15" })).rejects.toBeInstanceOf(GeenToegang);
    await expect(stelPlanVast(b, jap.id, { vastgesteldOp: "2099-01-01" })).rejects.toThrow(/toekomst/);
    expect(await stelPlanVast(b, jap.id, { vastgesteldOp: vandaagInBelgie(), vermelding: "Na advies comité" })).toBe(1);
    expect((await haalPlan(b, jap.id))!.status).toBe("vastgesteld");

    const actieId = (await haalPlan(b, jap.id))!.acties[0].id;
    await volgActieOp(await ctx(uitvoerder), actieId, { status: "in_uitvoering", voortgang: 60 });
    expect((await haalPlan(b, jap.id))!.status).toBe("vastgesteld");

    await werkPlanningBij(b, actieId, { verantwoordelijkeId: pUitvoerder, deadline: "2026-09-30", voortgang: "60" });
    const p = (await haalPlan(b, jap.id))!;
    expect(p.status).toBe("gewijzigd");
    expect(p.verschil!.gewijzigd[0].velden).toEqual(["deadline"]);
    const v1 = (await haalVaststelling(b, jap.id, 1))!;
    expect(v1.momentopname.acties[0].deadline).toBe("2026-06-30");
    expect(v1.vermelding).toBe("Na advies comité");
    await expect(c`update plan_vaststelling set vermelding = 'x' where plan_id = ${jap.id}`).rejects.toThrow(/niet gewijzigd/);
    expect(await stelPlanVast(b, jap.id, { vastgesteldOp: vandaagInBelgie() })).toBe(2);
    expect((await haalPlan(b, jap.id))!.status).toBe("vastgesteld");
  });

  it("Mijn taken: de verantwoordelijke volgt op zonder moduleniveau, maar wijzigt geen planning", async () => {
    const b = await ctx(bewerker);
    const r = await maakActie(b, { titel: "Ladder vervangen", verantwoordelijkeId: pUitvoerder, deadline: "2026-05-01" });
    const u = await ctx(uitvoerder);
    expect(u.rechten).not.toContain("acties.lezen");
    await expect(lijstActies(u)).rejects.toBeInstanceOf(GeenToegang);
    expect((await mijnTaken(u)).taken.map((t) => t.id)).toContain(r.id);
    const detail = (await haalActie(u, r.id))!;
    expect(detail.magOpvolgen).toBe(true);
    expect(detail.magBeheren).toBe(false);
    await expect(wijzigActie(u, r.id, { titel: "Ladder vervangen", deadline: "2027-01-01" })).rejects.toBeInstanceOf(GeenToegang);
    await expect(schrapActie(u, r.id, "geen zin")).rejects.toBeInstanceOf(GeenToegang);
    await expect(volgActieOp(u, r.id, { status: "geschrapt" })).rejects.toThrow(/Open, In uitvoering of Uitgevoerd/);
    await expect(volgActieOp(u, r.id, { status: "uitgevoerd", uitgevoerdOp: "2099-01-01" })).rejects.toThrow(/toekomst/);

    await voegActieBijlagenToe(u, r.id, [{ naam: "foto.pdf", inhoud: pdf("nieuwe ladder") }]);
    await volgActieOp(u, r.id, { status: "uitgevoerd", notitie: "Nieuwe ladder geleverd" });
    const na = (await haalActie(u, r.id))!;
    expect(na.status).toBe("uitgevoerd");
    expect(na.voortgang).toBe(100);
    expect(na.uitgevoerdOp).toBe(vandaagInBelgie());
    expect(na.historiek[0].toelichting).toBe("Nieuwe ladder geleverd");
    expect((await mijnTaken(u)).taken.map((t) => t.id)).not.toContain(r.id);
    expect((await mijnTaken(u, { afgerond: true })).taken.map((t) => t.id)).toContain(r.id);

    // De bijlage is zichtbaar voor wie acties ziet, niet voor een buitenstaander.
    const bestandId = na.bijlagen[0].bestandId;
    expect(await bestandVoorDownload(await ctx(kijker), bestandId)).not.toBeNull();
    expect(await bestandVoorDownload(await ctx(buitenstaander), bestandId)).toBeNull();

    // Een andere gebruiker zonder rechten kan deze actie niet opvolgen of zien.
    await expect(volgActieOp(await ctx(buitenstaander), r.id, { status: "open" })).rejects.toThrow();
  });

  it("verantwoordelijke: enkel een actieve persoon van hetzelfde bedrijf", async () => {
    const b = await ctx(bewerker);
    const a = await ctx(admin);
    const inactief = await maakPersoon(a, { voornaam: "Oud", achternaam: "Werknemer" });
    await zetPersoonActief(a, inactief, false);
    await expect(maakActie(b, { titel: "x", verantwoordelijkeId: inactief })).rejects.toThrow(/actieve persoon/);
    const persoonB = await maakPersoon(await ctx(adminB, B), { voornaam: "Ander", achternaam: "Bedrijf" });
    await expect(maakActie(b, { titel: "x", verantwoordelijkeId: persoonB })).rejects.toThrow();
    await expect(maakActie(b, { titel: "x", eenheidId: vestiging, domein: "bestaat_niet" })).rejects.toThrow(/domein/);
    const ok = await maakActie(b, { titel: "Stofzuiging", verantwoordelijkeId: pAnder, eenheidId: vestiging, domein: "arbeidshygiene", prioriteit: "hoog" });
    expect((await actiesVanPersoon(b, pAnder)).map((x) => x.id)).toContain(ok.id);
    expect((await haalActie(b, ok.id))!).toMatchObject({ eenheid: "Hoofdzetel", domein: "Arbeidshygiëne", verantwoordelijke: "Piet Zonderaccount" });
  });

  it("schrappen met reden; wissen enkel bij vergissing (maker, 24 uur, geen plan of koppeling)", async () => {
    const b = await ctx(bewerker);
    const r = await maakActie(b, { titel: "Dubbel ingevoerd" });
    await expect(wisActie(await ctx(admin), r.id)).rejects.toThrow(/aanmaakte/);
    await wisActie(b, r.id);
    expect(await haalActie(b, r.id)).toBeNull();
    expect((await lijstActies(b, { status: "alle" })).map((x) => x.id)).not.toContain(r.id);

    const s = await maakActie(b, { titel: "Te schrappen" });
    const jap = (await lijstPlannen(b)).find((p) => p.soort === "jap")!;
    await neemOpInPlan(b, s.id, jap.id);
    await expect(wisActie(b, s.id)).rejects.toThrow(/plan of is gekoppeld/);
    await expect(schrapActie(b, s.id, " ")).rejects.toThrow(/reden/);
    await schrapActie(b, s.id, "Niet meer nodig na verhuis");
    expect((await haalActie(b, s.id))!).toMatchObject({ status: "geschrapt", geschraptReden: "Niet meer nodig na verhuis" });
    // Heropenen kan, door wie mag bewerken.
    await volgActieOp(b, s.id, { status: "open" });
    expect((await haalActie(b, s.id))!.status).toBe("open");
    await haalUitPlan(b, s.id, jap.id);
    await expect(haalUitPlan(b, s.id, jap.id)).rejects.toThrow(/niet \(meer\)/);
    expect((await haalActie(b, s.id))!.historiek.map((h) => h.soort)).toEqual(expect.arrayContaining(["in_plan", "uit_plan"]));
  });

  it("van logboek naar actie: nieuwe actie, bestaande actie, vaste bronvermelding, ook na verwijderen van het item", async () => {
    const b = await ctx(bewerker);
    const melder = await ctx(uitvoerder);
    const item = await maakLogboekitem(melder, { titel: "Trapleuning los", tekst: "Trap naar de kelder" },
      [{ naam: "foto.pdf", inhoud: pdf("trap") }]);
    await expect(maakActieUitLogboek(await ctx(kijker), item.id, { titel: "x" })).rejects.toBeInstanceOf(GeenToegang);

    const r = await maakActieUitLogboek(b, item.id, { titel: "Trapleuning vastzetten", omschrijving: "Trap naar de kelder" });
    const d = (await haalActie(b, r.id))!;
    expect(d.bronnen).toHaveLength(1);
    expect(d.bronnen[0]).toMatchObject({ nummer: item.nummer, titel: "Trapleuning los", tekst: "Trap naar de kelder", auteur: "Uitvoerder" });
    expect(d.bijlagen).toHaveLength(1); // bijlage van het item, niet gekopieerd
    expect(d.onvolledig).toBe(true);
    expect((await actiesVanLogboekitem(b, item.id)).map((x) => x.nummer)).toEqual([r.nummer]);

    // Tweede melding over dezelfde trap: koppelen aan de bestaande actie.
    const item2 = await maakLogboekitem(melder, { titel: "Trap kelder nog steeds los" });
    await koppelLogboekAanActie(b, item2.id, r.nummer);
    await expect(koppelLogboekAanActie(b, item2.id, r.nummer)).rejects.toThrow(/al aan deze actie/);
    await expect(koppelLogboekAanActie(b, item2.id, "ACT-1999-0001")).rejects.toThrow(/Geen actie/);
    expect((await haalActie(b, r.id))!.bronnen).toHaveLength(2);

    // Een eerste koppeling sluit verdere niet uit; de historiek van het logboekitem noemt de koppeling.
    const h = (await historiekVan(b, item.id))!;
    expect(h.gebeurtenissen.map((g) => g.soort)).toContain("gekoppeld");

    // Gekoppeld item kan niet verwijderd worden; na ontkoppelen wel. De bronvermelding blijft.
    await expect(verwijderLogboekitem(b, item2.id)).rejects.toThrow(/gekoppeld/);
    const k = (await actiesVanLogboekitem(b, item2.id))[0];
    await ontkoppelLogboekVanActie(b, k.koppelingId);
    await verwijderLogboekitem(b, item2.id);
    const na = (await haalActie(b, r.id))!;
    expect(na.bronnen).toHaveLength(2);
    expect(na.bronnen[1]).toMatchObject({ titel: "Trap kelder nog steeds los", link: false });
    expect(na.bronnen[1].ontkoppeldOp).not.toBeNull();
  });

  it("vertrouwelijk logboekitem: bijlagen gaan niet mee, inhoud van de bron enkel voor wie vertrouwelijk mag lezen", async () => {
    const b = await ctx(bewerker);
    const melder = await ctx(uitvoerder);
    const item = await maakLogboekitem(melder, { titel: "Pesterijen op de werf", vertrouwelijk: true },
      [{ naam: "verslag.pdf", inhoud: pdf("geheim") }]);
    // De bewerker (geen admin) ziet het vertrouwelijke item niet en kan er dus geen actie van maken.
    await expect(maakActieUitLogboek(b, item.id, { titel: "x" })).rejects.toThrow(/Onbekend logboekitem/);
    const a = await ctx(admin);
    const r = await maakActieUitLogboek(a, item.id, { titel: "Gesprek met de ploeg" });
    expect((await haalActie(a, r.id))!.bijlagen).toHaveLength(0);
    expect((await haalActie(a, r.id))!.bronnen[0].titel).toBe("Pesterijen op de werf");
    const bijBewerker = (await haalActie(b, r.id))!.bronnen[0];
    expect(bijBewerker.titel).toBe("(vertrouwelijk)");
    expect(bijBewerker.tekst).toBeNull();
    expect(bijBewerker.link).toBe(false);
  });

  it("een nieuwe koppeling haalt een gearchiveerd logboekitem terug uit het archief", async () => {
    const b = await ctx(bewerker);
    const item = await maakLogboekitem(b, { titel: "Oud idee" });
    await archiveer(b, item.id);
    await maakActieUitLogboek(b, item.id, { titel: "Oud idee uitvoeren" });
    expect((await haalLogboekitem(b, item.id))!.gearchiveerdOp).toBeNull();
  });

  it("domeinen: enkel admin beheert; uitgeschakeld = niet meer te kiezen", async () => {
    await expect(voegDomeinToe(await ctx(bewerker), "Mobiliteit")).rejects.toBeInstanceOf(GeenToegang);
    const code = await voegDomeinToe(await ctx(admin), "Mobiliteit");
    await zetDomeinActief(await ctx(admin), code, false);
    await expect(maakActie(await ctx(bewerker), { titel: "x", domein: code })).rejects.toThrow(/domein/);
  });

  it("strikte scheiding tussen bedrijven", async () => {
    const r = await maakActie(await ctx(bewerker), { titel: "Enkel in A" });
    const bB = await ctx(adminB, B);
    expect(await haalActie(bB, r.id)).toBeNull();
    expect((await lijstActies(bB, { status: "alle" })).length).toBe(0);
    await expect(wijzigActie(bB, r.id, { titel: "gekaapt" })).rejects.toThrow(/Onbekende actie/);
    const planA = (await lijstPlannen(await ctx(admin)))[0];
    await expect(neemOpInPlan(await ctx(admin), r.id, planA.id)).resolves.toBeUndefined();
    const rB = await maakActie(bB, { titel: "In B" });
    await expect(neemOpInPlan(bB, rB.id, planA.id)).rejects.toThrow(/Onbekend plan/);
    // Rijbeveiliging: rechtstreeks in de databank als app-rol ziet B niets van A.
    const rijen = await c.begin(async (tx) => {
      await tx`select set_config('kis.bedrijf_id', ${B}, true), set_config('kis.gebruiker_id', ${adminB.id}, true)`;
      await tx`set local role kis_app`;
      return tx`select id from actie where id = ${r.id}`;
    });
    expect(rijen).toHaveLength(0);
  });

  it("de app-rol kan acties niet hard verwijderen en de historiek niet schrijven", async () => {
    const r = await maakActie(await ctx(bewerker), { titel: "Blijft bestaan" });
    await expect(c.begin(async (tx) => {
      await tx`select set_config('kis.bedrijf_id', ${A}, true), set_config('kis.gebruiker_id', ${bewerker.id}, true)`;
      await tx`set local role kis_app`;
      await tx`delete from actie where id = ${r.id}`;
    })).rejects.toThrow(/permission denied/);
    await expect(c.begin(async (tx) => {
      await tx`select set_config('kis.bedrijf_id', ${A}, true), set_config('kis.gebruiker_id', ${bewerker.id}, true)`;
      await tx`set local role kis_app`;
      await tx`insert into actie_gebeurtenis (bedrijf_id, actie_id, soort) values (${A}, ${r.id}, 'vervalst')`;
    })).rejects.toThrow(/permission denied/);
  });
});

describe.skipIf(!metDatabank)("evaluatie en vervolg (databank)", () => {
  let c: postgres.Sql;
  let admin: Gebruiker, uitvoerder: Gebruiker;
  let A: string, pU: string;
  const ctx = async (g: Gebruiker) => (await laadBedrijfsContext(g, A))!;

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    const beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    uitvoerder = await maakTestAccount(c, "Uitvoerder");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    await kenToegangToe(await ctx(admin), { email: uitvoerder.email, rol: "gebruiker" });
    pU = await maakPersoon(await ctx(admin), { voornaam: "Ulla", achternaam: "U", gebruikerId: uitvoerder.id });
  });
  afterAll(async () => { await c?.end(); await sluitDb(); });

  it("uitgevoerd zonder vervolg = doeltreffend (afgeleid); vervolg nodig of vervolgactie = vervolg nodig", async () => {
    const a = await ctx(admin);
    const r = await maakActie(a, { titel: "Valbeveiliging dak", verantwoordelijkeId: pU });
    await expect(evalueerActie(a, r.id, { evaluatie: "x", vervolgNodig: false })).rejects.toThrow(/pas wanneer/);
    expect((await haalActie(a, r.id))!.effectiviteit).toBeNull();
    await volgActieOp(await ctx(uitvoerder), r.id, { status: "uitgevoerd" });
    expect((await haalActie(a, r.id))!.effectiviteit).toBe("doeltreffend_afgeleid");
    expect((await lijstActies(a, { status: "alle", bijzonder: "doeltreffend" })).map((x) => x.id)).toContain(r.id);
    await expect(evalueerActie(await ctx(uitvoerder), r.id, { vervolgNodig: true })).rejects.toBeInstanceOf(GeenToegang);
    await evalueerActie(a, r.id, { evaluatie: "Ankerpunten ok, opleiding ontbreekt", vervolgNodig: true });
    const d = (await haalActie(a, r.id))!;
    expect(d).toMatchObject({ effectiviteit: "vervolg_nodig", evaluatie: "Ankerpunten ok, opleiding ontbreekt", geevalueerdDoorNaam: "Admin" });
    await evalueerActie(a, r.id, { vervolgNodig: false });
    expect((await haalActie(a, r.id))!.effectiviteit).toBe("doeltreffend_afgeleid");
  });

  it("vervolgactie: gekoppeld, meteen in het JAP van volgend jaar, zet vervolg nodig", async () => {
    const a = await ctx(admin);
    const r = await maakActie(a, { titel: "Ergonomie bureaus" });
    await volgActieOp(a, r.id, { status: "uitgevoerd" });
    const jap = await maakPlan(a, { soort: "jap", beginjaar: Number(vandaagInBelgie().slice(0, 4)) + 1 });
    const v = await maakVervolgactie(a, r.id, { titel: "Opvolgmeting bureaus" }, { planIds: [jap.id] });
    const orig = (await haalActie(a, r.id))!;
    expect(orig.vervolgNodig).toBe(true);
    expect(orig.effectiviteit).toBe("vervolg_nodig");
    expect(orig.vervolgacties.map((x) => x.nummer)).toEqual([v.nummer]);
    const nieuw = (await haalActie(a, v.id))!;
    expect(nieuw.vervolgVan.map((x) => x.id)).toEqual([r.id]);
    expect(nieuw.plannen.map((p) => p.planId)).toEqual([jap.id]);
    expect(nieuw.magWissen).toBe(false);
    expect((await lijstActies(a, { status: "alle", bijzonder: "vervolg_nodig" })).map((x) => x.id)).toContain(r.id);
  });
});

describe.skipIf(!metDatabank)("rollend GPP en overname (databank)", () => {
  let c: postgres.Sql;
  let admin: Gebruiker, uitvoerder: Gebruiker;
  let A: string, pU: string;
  const ctx = async (g: Gebruiker) => (await laadBedrijfsContext(g, A))!;

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    const beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    uitvoerder = await maakTestAccount(c, "Uitvoerder");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    await kenToegangToe(await ctx(admin), { email: uitvoerder.email, rol: "gebruiker" });
    pU = await maakPersoon(await ctx(admin), { voornaam: "Ulla", achternaam: "U", gebruikerId: uitvoerder.id });
  });
  afterAll(async () => { await c?.end(); await sluitDb(); });

  it("GPP actualiseren: nieuw GPP een jaar later, 5 jaar, vorige vervangen en bewaard; enkel lopende acties over te nemen", async () => {
    const a = await ctx(admin);
    const gpp = await maakPlan(a, { soort: "gpp", beginjaar: 2026, titel: "Preventieplan", inleiding: "Doelen" });
    const open = await maakActie(a, { titel: "Noodverlichting", verantwoordelijkeId: pU, deadline: "2025-06-30" }, { planIds: [gpp.id] });
    const klaar = await maakActie(a, { titel: "Brandoefening" }, { planIds: [gpp.id] });
    await volgActieOp(a, klaar.id, { status: "uitgevoerd" });
    const weg = await maakActie(a, { titel: "Oude machine" }, { planIds: [gpp.id] });
    await schrapActie(a, weg.id, "Machine verkocht");
    await stelPlanVast(a, gpp.id, { vastgesteldOp: vandaagInBelgie() });

    await expect(actualiseerGpp(await ctx(uitvoerder), gpp.id)).rejects.toBeInstanceOf(GeenToegang);
    const nieuw = await actualiseerGpp(a, gpp.id);
    expect(nieuw.naam).toBe("GPP 2027–2031");
    await expect(actualiseerGpp(a, gpp.id)).rejects.toThrow(/al geactualiseerd/);

    const p = (await haalPlan(a, nieuw.id))!;
    expect(p).toMatchObject({ titel: "Preventieplan", inleiding: "Doelen", status: "concept", vorigGppId: gpp.id });
    expect(p.vorig?.id).toBe(gpp.id);
    expect(p.overname.map((x) => x.id)).toEqual([open.id]);
    expect(p.overname[0]).toMatchObject({ achterstallig: true, eersteDeadline: "2025-06-30" });

    const oud = (await haalPlan(a, gpp.id))!;
    expect(oud.opvolger?.id).toBe(nieuw.id);
    expect(oud.overname).toEqual([]);
    expect(oud.vaststellingen).toHaveLength(1);
    expect((await lijstPlannen(a)).find((x) => x.id === gpp.id)!.vervangenDoor).toBe(nieuw.id);
    const later = await maakActie(a, { titel: "Later" });
    await expect(neemOpInPlan(a, later.id, gpp.id)).rejects.toThrow(/geactualiseerd/);
    // Een ander, los GPP in dezelfde periode blijft geweigerd.
    await expect(maakPlan(a, { soort: "gpp", beginjaar: 2029 })).rejects.toThrow(/al een globaal preventieplan/);

    expect(await neemOverUitVorigPlan(a, nieuw.id, [open.id, klaar.id])).toBe(1);
    const na = (await haalPlan(a, nieuw.id))!;
    expect(na.acties.map((x) => x.id)).toEqual([open.id]);
    expect(na.overname).toEqual([]);
    // Dezelfde actie, nog altijd ook in het vorige GPP.
    expect((await haalActie(a, open.id))!.plannen.map((x) => x.planId).sort()).toEqual([gpp.id, nieuw.id].sort());
    expect(await c`select count(*)::int as n from actie where bedrijf_id = ${A}`).toEqual([{ n: 4 }]);
  });

  it("JAP: niet-uitgevoerde acties van het vorige JAP overnemen, alles of een selectie", async () => {
    const a = await ctx(admin);
    const j1 = await maakPlan(a, { soort: "jap", beginjaar: 2030 });
    const x = await maakActie(a, { titel: "X", deadline: "2030-03-31" }, { planIds: [j1.id] });
    const y = await maakActie(a, { titel: "Y" }, { planIds: [j1.id] });
    const z = await maakActie(a, { titel: "Z" }, { planIds: [j1.id] });
    await volgActieOp(a, z.id, { status: "uitgevoerd" });
    const j2 = await maakPlan(a, { soort: "jap", beginjaar: 2031 });
    const p = (await haalPlan(a, j2.id))!;
    expect(p.vorig?.id).toBe(j1.id);
    expect(p.overname.map((r) => r.id).sort()).toEqual([x.id, y.id].sort());
    await expect(neemOverUitVorigPlan(a, j2.id, [])).rejects.toThrow(/minstens één/);
    await expect(neemOverUitVorigPlan(await ctx(uitvoerder), j2.id, [x.id])).rejects.toBeInstanceOf(GeenToegang);
    expect(await neemOverUitVorigPlan(a, j2.id, [x.id, z.id])).toBe(1);
    expect((await haalPlan(a, j2.id))!.overname.map((r) => r.id)).toEqual([y.id]);
    expect((await haalPlan(a, j1.id))!.overname).toEqual([]);
  });
});

describe.skipIf(!metDatabank)("aanvullingen uit het auditwerkboek (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let admin: Gebruiker, uitvoerder: Gebruiker;
  let A: string, pU: string;
  const ctx = async (g: Gebruiker) => (await laadBedrijfsContext(g, A))!;
  const jaar = Number(vandaagInBelgie().slice(0, 4));

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-opslag-"));
    zetOpslag(new LokaleOpslag(map));
    const beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    uitvoerder = await maakTestAccount(c, "Uitvoerder");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    await kenToegangToe(await ctx(admin), { email: uitvoerder.email, rol: "gebruiker" });
    pU = await maakPersoon(await ctx(admin), { voornaam: "Ulla", achternaam: "U", gebruikerId: uitvoerder.id });
  });
  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("gepland jaar volgt de prioriteit vanaf het startjaar van het lopende GPP; manueel gaat voor", async () => {
    const a = await ctx(admin);
    // Zonder GPP: basis = dit jaar.
    const los = await maakActie(a, { titel: "Los", prioriteit: "middel" });
    expect((await haalActie(a, los.id))!.geplandJaar).toBe(jaar + 2);
    await maakPlan(a, { soort: "gpp", beginjaar: jaar - 1 });
    const hoog = await maakActie(a, { titel: "Hoog", prioriteit: "hoog" });
    const laag = await maakActie(a, { titel: "Laag", prioriteit: "laag" });
    const zelf = await maakActie(a, { titel: "Zelf", prioriteit: "hoog", geplandJaar: String(jaar + 3) });
    expect((await haalActie(a, hoog.id))!).toMatchObject({ geplandJaar: jaar - 1, geplandJaarManueel: false, achterstallig: true });
    expect((await haalActie(a, laag.id))!.geplandJaar).toBe(jaar + 3);
    expect((await haalActie(a, zelf.id))!).toMatchObject({ geplandJaar: jaar + 3, geplandJaarManueel: true });
    // Prioriteit wijzigen: automatisch jaar volgt, manueel jaar blijft.
    await wijzigActie(a, laag.id, { titel: "Laag", prioriteit: "middel" });
    expect((await haalActie(a, laag.id))!.geplandJaar).toBe(jaar + 1);
    await wijzigActie(a, zelf.id, { titel: "Zelf", prioriteit: "laag", geplandJaar: String(jaar + 3) });
    expect((await haalActie(a, zelf.id))!.geplandJaar).toBe(jaar + 3);
    await expect(maakActie(a, { titel: "Fout", geplandJaar: "1990" })).rejects.toThrow(/gepland jaar/);
  });

  it("nieuw JAP stelt acties voor volgens gepland jaar; opnemen in een JAP zet het jaar", async () => {
    const a = await ctx(admin);
    const jap = await maakPlan(a, { soort: "jap", beginjaar: jaar + 1 });
    const p = (await haalPlan(a, jap.id))!;
    const titels = p.overname.map((x) => x.titel).sort();
    expect(titels).toEqual(["Hoog", "Laag"]); // Hoog (achterstallig) en Laag (nu middel: jaar + 1); niet Los (jaar + 2) of Zelf (jaar + 3)
    expect(p.overname.find((x) => x.titel === "Hoog")!.reden).toMatch(/nog niet afgewerkt/);
    const zelf = p.overname.length ? (await lijstActies(a, { zoek: "Zelf" }))[0] : null;
    await neemOpInPlan(a, zelf!.id, jap.id);
    expect((await haalActie(a, zelf!.id))!).toMatchObject({ geplandJaar: jaar + 1, geplandJaarManueel: true });
    expect(await neemOverUitVorigPlan(a, jap.id, p.overname.map((x) => x.id))).toBe(2);
    // Een vroeger jaar blijft staan (spoor van het doorschuiven).
    const hoog = (await lijstActies(a, { zoek: "Hoog" }))[0];
    expect(hoog.geplandJaar).toBe(jaar - 1);
    expect((await haalPlan(a, jap.id))!.overname).toEqual([]);
  });

  it("verantwoordelijke kan een functie, afdeling of externe organisatie zijn; Mijn taken enkel voor een persoon", async () => {
    const a = await ctx(admin);
    const afd = await maakEenheid(a, { soort: "afdeling", naam: "Technische dienst" });
    const ext = await maakExterneOrganisatie(a, { soort: "edpbw", naam: "Externe dienst X" });
    const f = await maakActie(a, { titel: "Beleidsverklaring", verantwoordelijke: "f:werkgever", deadline: "2027-01-31" });
    const e = await maakActie(a, { titel: "Keuring", verantwoordelijke: `e:${afd}` });
    const x = await maakActie(a, { titel: "Risicoanalyse", verantwoordelijke: `x:${ext}` });
    const p = await maakActie(a, { titel: "Persoonlijk", verantwoordelijke: `p:${pU}` });
    expect((await haalActie(a, f.id))!).toMatchObject({ verantwoordelijke: "Werkgever", onvolledig: false });
    expect((await haalActie(a, e.id))!.verantwoordelijke).toBe("Technische dienst");
    expect((await haalActie(a, x.id))!.verantwoordelijke).toBe("Externe dienst X");
    expect((await lijstActies(a, { verantwoordelijke: "f:werkgever" })).map((r) => r.id)).toEqual([f.id]);
    expect((await mijnTaken(await ctx(uitvoerder))).taken.map((t) => t.id)).toEqual([p.id]);
    // Wissel van soort: de vorige verantwoordelijke verdwijnt.
    await werkPlanningBij(a, f.id, { verantwoordelijke: `e:${afd}`, deadline: "", voortgang: "25" });
    expect((await haalActie(a, f.id))!).toMatchObject({ verantwoordelijkeFunctie: null, verantwoordelijkeEenheidId: afd });
    const h = (await haalActie(a, f.id))!.historiek.find((g) => g.soort === "gewijzigd")!.gegevens as { wijzigingen: { veld: string }[] };
    expect(h.wijzigingen.map((w) => w.veld)).toEqual(expect.arrayContaining(["verantwoordelijke_functie", "verantwoordelijke_eenheid_id"]));
    await expect(c`update actie set verantwoordelijke_functie = 'werkgever', verantwoordelijke_id = ${pU} where id = ${f.id}`).rejects.toThrow(/actie_een_verantwoordelijke/);
    await expect(maakActie(a, { titel: "Fout", verantwoordelijke: "f:onbestaand" })).rejects.toThrow(/functie/);
  });

  it("Codexboek, voortgang en document uit de bibliotheek", async () => {
    const a = await ctx(admin);
    const r = await maakActie(a, { titel: "Brandblussers", codexBoek: "III" });
    expect((await haalActie(a, r.id))!.codexBoek).toBe("III");
    expect((await lijstActies(a, { codexBoek: "III" })).map((x) => x.id)).toEqual([r.id]);
    await expect(maakActie(a, { titel: "Fout", codexBoek: "XI" })).rejects.toThrow(/Codexboek/);
    const doc = await maakDocument(a, { titel: "Keuringsverslag" }, { naam: "k.pdf", inhoud: new TextEncoder().encode("%PDF-1.4\nx\n%%EOF") });
    await koppelDocumentAanActie(a, r.id, doc.id);
    await koppelDocumentAanActie(a, r.id, doc.id); // tweede keer: geen dubbele koppeling
    const docs = await documentenVanActie(a, r.id);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ zichtbaar: true, titel: "Keuringsverslag", nummer: doc.nummer });
    await expect(koppelDocumentAanActie(await ctx(uitvoerder), r.id, doc.id)).rejects.toBeInstanceOf(GeenToegang);
    await ontkoppelDocumentVanActie(a, docs[0].koppelingId);
    expect(await documentenVanActie(a, r.id)).toEqual([]);
  });

  it("bedrijfsprofiel: aantal werknemers, categorie en opleidingsniveau IPA", async () => {
    const a = await ctx(admin);
    await wijzigKenmerken(a, { aantalWerknemers: "48", categorieOnderneming: "C", ipaOpleidingsniveau: "basisvorming" });
    expect(await c`select aantal_werknemers, categorie_onderneming, ipa_opleidingsniveau from bedrijf where id = ${A}`)
      .toEqual([{ aantal_werknemers: 48, categorie_onderneming: "C", ipa_opleidingsniveau: "basisvorming" }]);
    await expect(wijzigKenmerken(a, { categorieOnderneming: "E" })).rejects.toThrow(/categorie/);
    await expect(wijzigKenmerken(a, { aantalWerknemers: "-3" })).rejects.toThrow(/werknemers/);
    await expect(wijzigKenmerken(await ctx(uitvoerder), { aantalWerknemers: "1" })).rejects.toBeInstanceOf(GeenToegang);
  });
});
