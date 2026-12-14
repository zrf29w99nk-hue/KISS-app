/**
 * Logboek stap 4: verwerking, archief, verwijderregels, koppelingen,
 * historiek en jaarcijfers.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import { kenToegangToe, laadBedrijfsContext, maakBedrijf, type BedrijfsContext, type Gebruiker, zetModuleNiveaus } from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import { bestandVoorDownload } from "../src/kern/bestanden";
import { haalLogboekitem, lijstLogboek, maakLogboekitem, wijzigLogboekitem, voegBijlagenToe } from "../src/kern/logboek";
import {
  archiveer, archiveerInactieveItems, herstel, historiekVan, koppelLogboekitem, logboekInstellingen, maakVerwijderingOngedaan,
  ontkoppel, verwijderLogboekitem, wijzigArchieftermijn, wijzigStatus,
} from "../src/kern/logboek-verwerking";
import { berekenJaarcijfers, type JaarGebeurtenis } from "../src/kern/jaarcijfers-regels";
import { huidigJaar, jaarcijfersLogboek } from "../src/kern/jaarcijfers";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

/* ------------------------------------------------------------------ */
/* Jaarcijfers op een vaste testset met gekende uitkomst (zonder databank) */
/* ------------------------------------------------------------------ */

describe("jaarcijfers: definities op een testset met gekende uitkomst", () => {
  const g = (logboekitemId: string, jaar: number, soort: string, statusNa: string, automatisch?: boolean): JaarGebeurtenis =>
    ({ logboekitemId, jaar, soort, statusNa, automatisch });

  // Chronologisch, zoals de databank ze teruggeeft.
  const set: JaarGebeurtenis[] = [
    // 2025
    g("A", 2025, "aangemaakt", "nieuw"),
    g("B", 2025, "aangemaakt", "nieuw"),
    g("C", 2025, "aangemaakt", "nieuw"),
    g("D", 2025, "aangemaakt", "nieuw"),
    g("A", 2025, "status_gewijzigd", "in_verwerking"),
    g("A", 2025, "status_gewijzigd", "verwerkt"),       // A: verwerkt in 2025
    g("C", 2025, "gearchiveerd", "nieuw", false),        // C: onverwerkt handmatig gearchiveerd in 2025
    g("D", 2025, "verwijderd", "nieuw"),                 // D: verwijderd in 2025
    // 2026
    g("E", 2026, "aangemaakt", "nieuw"),
    g("F", 2026, "aangemaakt", "nieuw"),
    g("A", 2026, "status_gewijzigd", "in_verwerking"),  // A heropend ...
    g("A", 2026, "status_gewijzigd", "verwerkt"),       // ... en opnieuw verwerkt: telt NIET opnieuw
    g("B", 2026, "status_gewijzigd", "verwerkt"),       // B: registratie 2025, verwerkt in 2026
    g("C", 2026, "hersteld", "nieuw"),
    g("C", 2026, "gearchiveerd", "nieuw", true),         // C: opnieuw gearchiveerd, nu automatisch
    g("E", 2026, "status_gewijzigd", "verwerkt"),
    g("E", 2026, "gearchiveerd", "verwerkt", true),      // verwerkt gearchiveerd: telt niet als onverwerkt gearchiveerd
    g("D", 2026, "verwijdering_ongedaan", "nieuw"),     // D terug: weer achterstand
    g("F", 2026, "verwijderd", "nieuw"),
    // 2027: mag de cijfers van 2026 niet beïnvloeden
    g("C", 2027, "hersteld", "nieuw"),
    g("C", 2027, "status_gewijzigd", "verwerkt"),
    g("G", 2027, "aangemaakt", "nieuw"),
  ];

  it("2025", () => {
    expect(berekenJaarcijfers(set, 2025)).toEqual({
      jaar: 2025, nieuw: 4, verwerkt: 1,
      onverwerktEinde: 2, onverwerktEindeGearchiveerd: 1, // B en C (C in archief); D verwijderd
      onverwerktGearchiveerd: 1, onverwerktGearchiveerdAutomatisch: 0, onverwerktGearchiveerdHandmatig: 1,
      verwijderd: 1,
    });
  });

  it("2026: heropenen telt niet dubbel, archiveren verbergt de achterstand niet", () => {
    expect(berekenJaarcijfers(set, 2026)).toEqual({
      jaar: 2026, nieuw: 2, verwerkt: 2, // B en E; A niet opnieuw
      onverwerktEinde: 2, onverwerktEindeGearchiveerd: 1, // C (archief) en D (terug); F verwijderd
      onverwerktGearchiveerd: 1, onverwerktGearchiveerdAutomatisch: 1, onverwerktGearchiveerdHandmatig: 0,
      verwijderd: 1,
    });
  });

  it("2027 en een jaar zonder gegevens", () => {
    expect(berekenJaarcijfers(set, 2027)).toMatchObject({ nieuw: 1, verwerkt: 1, onverwerktEinde: 2, verwijderd: 0 });
    expect(berekenJaarcijfers(set, 2024)).toMatchObject({ nieuw: 0, verwerkt: 0, onverwerktEinde: 0 });
  });

  it("archiveren alleen verandert de achterstand niet", () => {
    const zonder = [g("X", 2026, "aangemaakt", "nieuw"), g("Y", 2026, "aangemaakt", "nieuw")];
    const met = [...zonder, g("X", 2026, "gearchiveerd", "nieuw", true), g("Y", 2026, "gearchiveerd", "nieuw", false)];
    expect(berekenJaarcijfers(met, 2026).onverwerktEinde).toBe(berekenJaarcijfers(zonder, 2026).onverwerktEinde);
    expect(berekenJaarcijfers(met, 2026).onverwerktEindeGearchiveerd).toBe(2);
  });
});

/* ------------------------------------------------------------------ */

describe.skipIf(!metDatabank)("logboek verwerking (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, gewoneA2: Gebruiker, prevA: Gebruiker, adminB: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }
  const soorten = async (id: string) =>
    (await c`select soort from logboek_gebeurtenis where logboekitem_id = ${id} order by tijdstip, id`).map((r) => r.soort);
  /**
   * Doet alsof een item al zoveel dagen geleden werd ingevoerd en sindsdien
   * stil lag (enkel voor tests: triggers tijdelijk uit om registratie en
   * historiek terug in de tijd te zetten).
   */
  const verouder = (id: string, dagen: number) => c.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update logboekitem set aangemaakt_op = now() - make_interval(days => ${dagen}),
      gewijzigd_op = now() - make_interval(days => ${dagen}), laatste_activiteit_op = now() - make_interval(days => ${dagen})
      where id = ${id}`;
    await tx`update logboek_gebeurtenis set tijdstip = now() - make_interval(days => ${dagen})
      where logboekitem_id = ${id} and soort = 'aangemaakt'`;
  });

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-opslag-"));
    zetOpslag(new LokaleOpslag(map));
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    adminA = await maakTestAccount(c, "AdminA");
    gewoneA = await maakTestAccount(c, "GewoneA");
    gewoneA2 = await maakTestAccount(c, "GewoneA2");
    prevA = await maakTestAccount(c, "PrevA");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "admin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(adminA, A);
    await kenToegangToe(a, { email: gewoneA.email, rol: "gebruiker" });
    await kenToegangToe(a, { email: gewoneA2.email, rol: "gebruiker" });
    // Vroegere preventiemedewerker: gebruiker met logboek en bibliotheek op "bewerken".
    await kenToegangToe(a, { email: prevA.email, rol: "gebruiker" });
    await zetModuleNiveaus(a, prevA.id, { logboek: "bewerken", bibliotheek: "bewerken" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  /* ---------- Verwerken ---------- */

  it("een verwerker wijzigt de status met toelichting; de historiek noteert wie, wanneer en van-naar", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Nooduitgang geblokkeerd" });
    await wijzigStatus(await ctx(prevA, A), r.id, "in_verwerking");
    await wijzigStatus(await ctx(prevA, A), r.id, "verwerkt", "Actie voorgesteld voor het JAP");
    const h = await historiekVan(await ctx(gewoneA, A), r.id);
    expect(h?.gebeurtenissen.map((g) => [g.soort, g.statusVoor, g.statusNa])).toEqual([
      ["aangemaakt", "nieuw", "nieuw"],
      ["status_gewijzigd", "nieuw", "in_verwerking"],
      ["status_gewijzigd", "in_verwerking", "verwerkt"],
    ]);
    expect(h?.gebeurtenissen[2].toelichting).toBe("Actie voorgesteld voor het JAP");
    expect(h?.gebeurtenissen[2].doorNaam).toBe("PrevA");
    // Heropenen kan.
    await wijzigStatus(await ctx(adminA, A), r.id, "in_verwerking", "Toch nog navragen");
    expect((await haalLogboekitem(await ctx(gewoneA, A), r.id))?.status).toBe("in_verwerking");
  });

  it("een gewone gebruiker kan geen status wijzigen; onbekende status of dezelfde status wordt geweigerd", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Status test" });
    await expect(wijzigStatus(await ctx(gewoneA, A), r.id, "verwerkt")).rejects.toThrow(/geen toegang/i);
    await expect(wijzigStatus(await ctx(prevA, A), r.id, "afgewerkt")).rejects.toThrow(/Onbekende status/);
    await expect(wijzigStatus(await ctx(prevA, A), r.id, "nieuw")).rejects.toThrow(/al de status/);
    await expect(wijzigStatus(await ctx(adminB, B), r.id, "verwerkt")).rejects.toThrow(/Onbekend logboekitem/);
  });

  it("aanvullingen en bijlagen komen in de historiek, zonder inhoud", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Historiek" }, [{ naam: "eerste.png", inhoud: PNG }]);
    await wijzigLogboekitem(await ctx(gewoneA, A), r.id, { titel: "Historiek aangevuld", tekst: "geheime details" });
    await voegBijlagenToe(await ctx(gewoneA, A), r.id, [{ naam: "tweede.png", inhoud: PNG }]);
    const h = await historiekVan(await ctx(gewoneA, A), r.id);
    expect(h?.gebeurtenissen.map((g) => g.soort)).toEqual(["aangemaakt", "aangevuld", "bijlage_toegevoegd"]);
    expect(h?.gebeurtenissen[1].gegevens).toEqual({ velden: ["titel", "tekst"] });
    expect(JSON.stringify(h)).not.toContain("geheime details");
  });

  /* ---------- Archief ---------- */

  it("archiveren: uit de werklijst, wel doorzoekbaar en in het archief; status blijft; niet meer aan te vullen", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Archiefkandidaat kantoor" });
    await wijzigStatus(await ctx(prevA, A), r.id, "in_verwerking");
    await archiveer(await ctx(prevA, A), r.id, "Dubbel met LB-x");
    const p = await ctx(prevA, A);
    expect((await lijstLogboek(p)).some((i) => i.id === r.id)).toBe(false);
    expect((await lijstLogboek(p, { archief: "archief" })).some((i) => i.id === r.id)).toBe(true);
    expect((await lijstLogboek(await ctx(gewoneA2, A), { zoek: "Archiefkandidaat" })).map((i) => i.id)).toContain(r.id);
    const item = await haalLogboekitem(p, r.id);
    expect(item?.status).toBe("in_verwerking");
    expect(item?.gearchiveerdDoorNaam).toBe("PrevA");
    expect(item?.archiefAutomatisch).toBe(false);
    expect(item?.magAanvullen).toBe(false);
    await expect(wijzigLogboekitem(p, r.id, { titel: "Toch wijzigen" })).rejects.toThrow(/gearchiveerd/);
    await expect(wijzigStatus(p, r.id, "verwerkt")).rejects.toThrow(/gearchiveerd/);
    // Ook de databank zelf weigert het.
    await expect(c`update logboekitem set titel = 'achterdeur' where id = ${r.id}`).rejects.toThrow(/gearchiveerd/);
    await expect(archiveer(await ctx(gewoneA, A), r.id)).rejects.toThrow(/geen toegang/i);
  });

  it("herstellen start een nieuwe activiteitsperiode en zet het item terug in de werklijst", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Herstel mij" });
    await verouder(r.id, 100);
    await archiveer(await ctx(prevA, A), r.id);
    await herstel(await ctx(prevA, A), r.id);
    const [rij] = await c`select gearchiveerd_op, laatste_activiteit_op > now() - interval '1 minute' as vers from logboekitem where id = ${r.id}`;
    expect(rij.gearchiveerd_op).toBeNull();
    expect(rij.vers).toBe(true);
    expect((await lijstLogboek(await ctx(prevA, A))).some((i) => i.id === r.id)).toBe(true);
    expect(await soorten(r.id)).toEqual(["aangemaakt", "gearchiveerd", "hersteld"]);
  });

  it("automatisch archiveren na de termijn zonder activiteit; bekijken telt niet", async () => {
    const oud = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Lang stil" });
    const jong = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Recent" });
    await verouder(oud.id, 400);
    await verouder(jong.id, 200);
    // Bekijken verandert de laatste activiteit niet.
    const voor = (await c`select laatste_activiteit_op from logboekitem where id = ${oud.id}`)[0].laatste_activiteit_op;
    await haalLogboekitem(await ctx(prevA, A), oud.id);
    await lijstLogboek(await ctx(gewoneA2, A));
    expect((await c`select laatste_activiteit_op from logboekitem where id = ${oud.id}`)[0].laatste_activiteit_op).toEqual(voor);

    expect(await archiveerInactieveItems(await ctx(gewoneA2, A))).toBeGreaterThanOrEqual(1);
    const [o] = await c`select gearchiveerd_op, gearchiveerd_door, archief_automatisch,
      gearchiveerd_op = laatste_activiteit_op + interval '365 days' as op_termijn from logboekitem where id = ${oud.id}`;
    expect(o.archief_automatisch).toBe(true);
    expect(o.gearchiveerd_door).toBeNull();
    expect(o.op_termijn).toBe(true); // tijdstip = moment waarop de termijn verstreek
    expect((await c`select gearchiveerd_op from logboekitem where id = ${jong.id}`)[0].gearchiveerd_op).toBeNull();
    const [g] = await c`select door, gegevens from logboek_gebeurtenis where logboekitem_id = ${oud.id} and soort = 'gearchiveerd'`;
    expect(g.door).toBeNull();
    expect(g.gegevens).toEqual({ automatisch: true });
    // Ook in het activiteitenlog zonder persoon.
    const [log] = await c`select gebruiker_id from activiteit_log where object_id = ${oud.id} and handeling = 'gewijzigd' and wijzigingen ? 'gearchiveerd_op'`;
    expect(log.gebruiker_id).toBeNull();
  });

  it("automatisch gearchiveerde achterstand blijft in de jaarcijfers", async () => {
    const beheer = await maakTestAccount(c, "AdminD");
    const D = (await maakBedrijf(beheerder.id, { naam: "Bedrijf D", beheerder: { email: beheer.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(beheer, D);
    const r = await maakLogboekitem(a, { titel: "Vergeten melding" });
    await verouder(r.id, 380); // ingevoerd 380 dagen geleden: termijn verstreek 15 dagen geleden
    const [{ j }] = await c`select extract(year from (now() - interval '15 days') at time zone 'Europe/Brussels')::int j`;
    const voor = (await jaarcijfersLogboek(a, j)).cijfers; // archiveert eerst automatisch
    expect(voor.onverwerktEinde).toBe(1);
    expect(voor.onverwerktEindeGearchiveerd).toBe(1);
    expect(voor.onverwerktGearchiveerdAutomatisch).toBe(1);
    await expect(c`update logboekitem set laatste_activiteit_op = aangemaakt_op - interval '1 day' where id = ${r.id}`)
      .rejects.toThrow(/activiteit_na_registratie/);
  });

  it("archieftermijn: enkel admin (ook niet wie het logboek bewerkt); binnen grenzen; kortere termijn geldt meteen", async () => {
    await expect(wijzigArchieftermijn(await ctx(gewoneA, A), 180)).rejects.toThrow(/geen toegang/i);
    await expect(wijzigArchieftermijn(await ctx(prevA, A), 180)).rejects.toThrow(/geen toegang/i);
    await wijzigArchieftermijn(await ctx(adminA, A), 400);
    expect((await logboekInstellingen(await ctx(gewoneA, A))).archiefNaDagen).toBe(400);
    await expect(wijzigArchieftermijn(await ctx(adminA, A), 5)).rejects.toThrow(/tussen/);
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Halfjaar stil" });
    await verouder(r.id, 200);
    await archiveerInactieveItems(await ctx(adminA, A));
    expect((await c`select gearchiveerd_op from logboekitem where id = ${r.id}`)[0].gearchiveerd_op).toBeNull();
    await wijzigArchieftermijn(await ctx(adminA, A), 180);
    expect((await logboekInstellingen(await ctx(gewoneA, A))).archiefNaDagen).toBe(180);
    await archiveerInactieveItems(await ctx(adminA, A));
    expect((await c`select gearchiveerd_op from logboekitem where id = ${r.id}`)[0].gearchiveerd_op).not.toBeNull();
    // Bedrijf B behoudt de standaard.
    expect((await logboekInstellingen(await ctx(adminB, B))).archiefNaDagen).toBe(365);
    await wijzigArchieftermijn(await ctx(adminA, A), 365);
  });

  /* ---------- Koppelingen ---------- */

  it("een nieuwe koppeling telt als activiteit en haalt een gearchiveerd item terug uit het archief", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Later gekoppeld" });
    await archiveer(await ctx(prevA, A), r.id);
    const k = await koppelLogboekitem(await ctx(prevA, A), r.id, { type: "melding", id: "test-melding-1" });
    const item = await haalLogboekitem(await ctx(prevA, A), r.id);
    expect(item?.gearchiveerdOp).toBeNull();
    expect(await soorten(r.id)).toEqual(["aangemaakt", "gearchiveerd", "hersteld", "gekoppeld"]);
    const h = await historiekVan(await ctx(prevA, A), r.id);
    expect(h?.gebeurtenissen[2].toelichting).toMatch(/koppeling/);
    expect(h?.koppelingen.map((x) => x.doelType)).toEqual(["melding"]);
    await expect(koppelLogboekitem(await ctx(prevA, A), r.id, { type: "melding", id: "test-melding-1" })).rejects.toThrow(/bestaat al/);
    await expect(koppelLogboekitem(await ctx(gewoneA, A), r.id, { type: "inspectie", id: "x" })).rejects.toThrow(/geen toegang/i);
    // Een koppeling kan in een ander bedrijf niet bestaan.
    await expect(koppelLogboekitem(await ctx(adminB, B), r.id, { type: "melding", id: "y" })).rejects.toThrow(/Onbekend/);
    await ontkoppel(await ctx(prevA, A), k);
    expect(await soorten(r.id)).toContain("ontkoppeld");
  });

  it("bij Verwerkt legt de historiek automatisch vast naar welke hoofdstukken het item gekoppeld is", async () => {
    const p = await ctx(prevA, A);
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Naar melding en actie" });
    await koppelLogboekitem(p, r.id, { type: "melding", id: "MEL-1" });
    await koppelLogboekitem(p, r.id, { type: "inspectie", id: "INS-1" });
    await wijzigStatus(p, r.id, "verwerkt");
    const zonder = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Zonder koppeling" });
    await wijzigStatus(p, zonder.id, "in_verwerking");
    await wijzigStatus(p, zonder.id, "verwerkt");
    const g = async (id: string) => (await historiekVan(p, id))!.gebeurtenissen.filter((x) => x.soort === "status_gewijzigd").map((x) => x.gegevens);
    expect(await g(r.id)).toEqual([{ koppelingen: [{ type: "melding", id: "MEL-1" }, { type: "inspectie", id: "INS-1" }] }]);
    expect(await g(zonder.id)).toEqual([{}, { koppelingen: [] }]);
  });

  /* ---------- Verwijderen ---------- */

  it("de auteur verwijdert een eigen nieuw item; het verdwijnt voor gewone gebruikers, nummer en historiek blijven", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Per vergissing ingevoerd" }, [{ naam: "foto.png", inhoud: PNG }]);
    const bijlage = (await haalLogboekitem(await ctx(gewoneA, A), r.id))!.bijlagen[0].bestandId;
    await expect(verwijderLogboekitem(await ctx(gewoneA2, A), r.id)).rejects.toThrow(/niet verwijderen/);
    await verwijderLogboekitem(await ctx(gewoneA, A), r.id, "Dubbel ingevoerd");
    expect(await haalLogboekitem(await ctx(gewoneA, A), r.id)).toBeNull();
    expect((await lijstLogboek(await ctx(gewoneA, A), { zoek: "vergissing" })).length).toBe(0);
    expect((await lijstLogboek(await ctx(prevA, A), { zoek: "vergissing" })).length).toBe(0);
    expect(await bestandVoorDownload(await ctx(gewoneA2, A), bijlage)).toBeNull();
    // Een verwerker vindt het terug via de filter en kan het ongedaan maken.
    expect((await lijstLogboek(await ctx(prevA, A), { verwijderd: true })).map((i) => i.id)).toContain(r.id);
    expect((await lijstLogboek(await ctx(gewoneA, A), { verwijderd: true })).map((i) => i.id)).not.toContain(r.id);
    const v = await haalLogboekitem(await ctx(prevA, A), r.id);
    expect(v?.verwijderReden).toBe("Dubbel ingevoerd");
    expect(v?.magAanvullen).toBe(false);
    await expect(maakVerwijderingOngedaan(await ctx(gewoneA, A), r.id)).rejects.toThrow(/geen toegang/i);
    await maakVerwijderingOngedaan(await ctx(prevA, A), r.id);
    expect(await haalLogboekitem(await ctx(gewoneA, A), r.id)).not.toBeNull();
    expect(await soorten(r.id)).toEqual(["aangemaakt", "verwijderd", "verwijdering_ongedaan"]);
    // Fysiek verwijderen blijft onmogelijk.
    expect((await c`select count(*)::int n from logboekitem where id = ${r.id}`)[0].n).toBe(1);
  });

  it("de auteur kan niet meer verwijderen zodra het item in verwerking is; een verwerker wel", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "In verwerking verwijderen" });
    await wijzigStatus(await ctx(prevA, A), r.id, "in_verwerking");
    await expect(verwijderLogboekitem(await ctx(gewoneA, A), r.id)).rejects.toThrow(/al verwerkt/);
    await verwijderLogboekitem(await ctx(prevA, A), r.id);
  });

  it("een gekoppeld item kan niet via de gewone verwijderfunctie verdwijnen (app én databank)", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Gekoppeld, blijft" });
    await koppelLogboekitem(await ctx(prevA, A), r.id, { type: "inspectie", id: "INS-test" });
    await expect(verwijderLogboekitem(await ctx(prevA, A), r.id)).rejects.toThrow(/gekoppeld/);
    await expect(verwijderLogboekitem(await ctx(gewoneA, A), r.id)).rejects.toThrow(/gekoppeld|verwijderen/);
    await expect(c`update logboekitem set verwijderd_op = now() where id = ${r.id}`).rejects.toThrow(/KIS_LOGBOEK_GEKOPPELD/);
    // Een verwijderd item kan niet gekoppeld worden.
    const d = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Weg" });
    await verwijderLogboekitem(await ctx(gewoneA, A), d.id);
    await expect(koppelLogboekitem(await ctx(prevA, A), d.id, { type: "inspectie", id: "INS-2" })).rejects.toThrow(/Onbekend|verwijderd/);
  });

  /* ---------- Historiek is onveranderlijk ---------- */

  it("de historiek kan niet gewijzigd of gewist worden; de app kan er niet zelf in schrijven", async () => {
    await expect(c`update logboek_gebeurtenis set soort = 'aangevuld'`).rejects.toThrow(/niet gewijzigd/);
    await expect(c`delete from logboek_gebeurtenis`).rejects.toThrow(/niet gewijzigd/);
    const [item] = await c`select id from logboekitem where bedrijf_id = ${A} limit 1`;
    await expect(c.begin(async (tx) => {
      await tx`set local role kis_app`;
      await tx`select set_config('kis.bedrijf_id', ${A}, true)`;
      await tx`insert into logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, status_voor, status_na)
        values (${A}, ${item.id}, 'status_gewijzigd', 'nieuw', 'verwerkt')`;
    })).rejects.toThrow(/permission denied/);
    // Rijbeveiliging: in bedrijf B geen historiek van A.
    const n = await c.begin(async (tx) => {
      await tx`set local role kis_app`;
      await tx`select set_config('kis.bedrijf_id', ${B}, true)`;
      return tx`select count(*)::int n from logboek_gebeurtenis where bedrijf_id = ${A}`;
    });
    expect(n[0].n).toBe(0);
  });

  /* ---------- Jaarcijfers op echte gegevens ---------- */

  it("jaarcijfers: kloppen op een gekende set, archiveren verandert de achterstand niet", async () => {
    const beheer = await maakTestAccount(c, "AdminC");
    const C = (await maakBedrijf(beheerder.id, { naam: "Bedrijf C", beheerder: { email: beheer.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(beheer, C);
    const jaar = huidigJaar();
    const [i1, i2, i3, i4] = await Promise.all(["Eén", "Twee", "Drie", "Vier"].map((t) => maakLogboekitem(a, { titel: t })));
    await wijzigStatus(a, i1.id, "verwerkt");
    await wijzigStatus(a, i2.id, "in_verwerking");
    await verwijderLogboekitem(a, i4.id);
    const voor = (await jaarcijfersLogboek(a, jaar)).cijfers;
    expect(voor).toMatchObject({ nieuw: 4, verwerkt: 1, onverwerktEinde: 2, onverwerktEindeGearchiveerd: 0, verwijderd: 1 });

    await archiveer(a, i2.id);
    await archiveer(a, i3.id);
    await archiveer(a, i1.id); // verwerkt item archiveren: telt niet als onverwerkt gearchiveerd
    const na = await jaarcijfersLogboek(a, jaar);
    expect(na.cijfers).toEqual({
      jaar, nieuw: 4, verwerkt: 1,
      onverwerktEinde: 2, onverwerktEindeGearchiveerd: 2,
      onverwerktGearchiveerd: 2, onverwerktGearchiveerdAutomatisch: 0, onverwerktGearchiveerdHandmatig: 2,
      verwijderd: 1,
    });
    expect(na.jaren).toContain(jaar);
    expect((await jaarcijfersLogboek(a, jaar - 1)).cijfers.nieuw).toBe(0);
    // Ander bedrijf: eigen cijfers; gewone gebruiker: geen toegang.
    expect((await jaarcijfersLogboek(await ctx(adminB, B), jaar)).cijfers.nieuw).toBe(0);
    await expect(jaarcijfersLogboek(await ctx(gewoneA, A), jaar)).rejects.toThrow(/geen toegang/i);
  });
});
