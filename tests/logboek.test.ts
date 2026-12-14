/**
 * Logboek (stap 3): snelle invoer, zichtbaarheid, zoeken binnen het actieve
 * bedrijf, aanvullen en bijlagen.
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
import {
  controleerInvoer, haalLogboekitem, lijstLogboek, logboekNummer, maakLogboekitem, verwijderBijlage, voegBijlagenToe,
  wijzigLogboekitem,
} from "../src/kern/logboek";

const PDF = new TextEncoder().encode("%PDF-1.4\ntestinhoud\n%%EOF");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("invoercontrole logboek", () => {
  it("titel is verplicht; spaties alleen tellen niet", () => {
    expect(() => controleerInvoer({ titel: "" })).toThrow(/titel/);
    expect(() => controleerInvoer({ titel: "   \n " })).toThrow(/titel/);
    expect(controleerInvoer({ titel: "  Losse   tegel  " })).toEqual({ titel: "Losse tegel", tekst: null, categorie: null, vertrouwelijk: false });
  });

  it("weigert onbekende categorieën en te lange titels", () => {
    expect(() => controleerInvoer({ titel: "x", categorie: "Verzonnen categorie!" })).toThrow(KisFout);
    expect(() => controleerInvoer({ titel: "x".repeat(201) })).toThrow(/te lang/);
    expect(controleerInvoer({ titel: "x", categorie: "suggestie" }).categorie).toBe("suggestie");
  });

  it("maakt leesbare nummers", () => {
    expect(logboekNummer({ jaar: 2026, volgnummer: 42 })).toBe("LB-2026-0042");
  });
});

describe.skipIf(!metDatabank)("logboek (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, gewoneA2: Gebruiker, prevA: Gebruiker, adminB: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }
  const aantal = async (q: string) => Number((await c.unsafe(q))[0].n);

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

  it("een titel alleen volstaat; nummer en registratie zet de databank", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Losliggende kabel in gang 3" });
    expect(r.nummer).toMatch(/^LB-\d{4}-0001$/);
    const item = await haalLogboekitem(await ctx(gewoneA, A), r.id);
    expect(item?.titel).toBe("Losliggende kabel in gang 3");
    expect(item?.tekst).toBeNull();
    expect(item?.categorie).toBeNull();
    expect(item?.status).toBe("nieuw");
    expect(item?.bronkanaal).toBe("web");
    expect(item?.auteur).toBe("GewoneA");
  });

  it("zonder titel wordt niets bewaard, ook geen bijlage", async () => {
    const voorItems = await aantal("select count(*) n from logboekitem");
    const voorBestanden = await aantal("select count(*) n from bestand");
    await expect(maakLogboekitem(await ctx(gewoneA, A), { titel: "  ", tekst: "foto in bijlage" },
      [{ naam: "foto.png", inhoud: PNG }])).rejects.toThrow(/titel/);
    expect(await aantal("select count(*) n from logboekitem")).toBe(voorItems);
    expect(await aantal("select count(*) n from bestand")).toBe(voorBestanden);
  });

  it("ook de databank weigert een lege titel", async () => {
    await expect(c`insert into logboekitem (bedrijf_id, jaar, volgnummer, titel, aangemaakt_door, gewijzigd_door)
      values (${A}, 0, 0, ${"  "}, ${gewoneA.id}, ${gewoneA.id})`).rejects.toThrow(/titel_verplicht/);
  });

  it("item met tekst, categorie en bijlagen wordt in één keer bewaard; bijlagen via bestandsgebruik", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A),
      { titel: "Bijna-ongeval heftruck", tekst: "Voetganger moest opzij springen.", categorie: "incident" },
      [{ naam: "situatie.png", inhoud: PNG }, { naam: "schets.pdf", inhoud: PDF }]);
    const item = await haalLogboekitem(await ctx(gewoneA, A), r.id);
    expect(item?.bijlagen.map((b) => b.naam).sort()).toEqual(["schets.pdf", "situatie.png"]);
    // In gebruik: de bijlage kan niet los verwijderd worden.
    await expect(verwijderBestand(await ctx(gewoneA, A), item!.bijlagen[0].bestandId)).rejects.toThrow(/nog gebruikt/);
  });

  it("één fout bestand: niets bewaard (geen item, geen bestanden)", async () => {
    const voorItems = await aantal("select count(*) n from logboekitem");
    const voorBestanden = await aantal("select count(*) n from bestand");
    await expect(maakLogboekitem(await ctx(gewoneA, A), { titel: "Met fout bestand" },
      [{ naam: "goed.png", inhoud: PNG }, { naam: "vals.pdf", inhoud: new TextEncoder().encode("<html>") }])).rejects.toThrow(KisFout);
    expect(await aantal("select count(*) n from logboekitem")).toBe(voorItems);
    expect(await aantal("select count(*) n from bestand")).toBe(voorBestanden);
  });

  it("nummers lopen per bedrijf op, zonder dubbels bij gelijktijdige invoer", async () => {
    const a = await ctx(gewoneA2, A);
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => maakLogboekitem(a, { titel: `Gelijktijdig ${i}` })));
    expect(new Set(rs.map((r) => r.nummer)).size).toBe(8);
    const b = await maakLogboekitem(await ctx(adminB, B), { titel: "Eerste in B" });
    expect(b.nummer).toMatch(/-0001$/);
  });

  it("iedereen ziet alle gewone items; een vertrouwelijk item enkel de auteur en de admin", async () => {
    const geheim = await maakLogboekitem(await ctx(gewoneA2, A),
      { titel: "Ongeval Jan, snijwonde", vertrouwelijk: true }, [{ naam: "verslag.pdf", inhoud: PDF }]);
    const lijstA = await lijstLogboek(await ctx(gewoneA, A));
    expect(lijstA.some((i) => i.aangemaaktDoor === gewoneA2.id)).toBe(true); // gewone items van een ander: zichtbaar
    expect(lijstA.some((i) => i.id === geheim.id)).toBe(false);
    expect(await haalLogboekitem(await ctx(gewoneA, A), geheim.id)).toBeNull();
    expect((await lijstLogboek(await ctx(gewoneA, A), { zoek: "snijwonde" })).length).toBe(0);
    // De bijlage van een vertrouwelijk item opent ook niet.
    const bijlage = (await haalLogboekitem(await ctx(gewoneA2, A), geheim.id))!.bijlagen[0].bestandId;
    expect(await bestandVoorDownload(await ctx(gewoneA, A), bijlage)).toBeNull();
    expect(await bestandVoorDownload(await ctx(gewoneA2, A), bijlage)).not.toBeNull();
    // Auteur en admin zien het wel; wie het logboek bewerkt maar geen admin is, niet (BESLIST 14/12/2026).
    expect((await haalLogboekitem(await ctx(gewoneA2, A), geheim.id))?.vertrouwelijk).toBe(true);
    expect(await haalLogboekitem(await ctx(prevA, A), geheim.id)).toBeNull();
    expect(await bestandVoorDownload(await ctx(prevA, A), bijlage)).toBeNull();
    expect(await haalLogboekitem(await ctx(adminA, A), geheim.id)).not.toBeNull();
    expect((await lijstLogboek(await ctx(adminA, A))).some((i) => i.id === geheim.id)).toBe(true);
  });

  it("vertrouwelijk aan- of afzetten via aanvullen; daarna zichtbaar of niet", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA2, A), { titel: "Eerst gewoon" });
    expect(await haalLogboekitem(await ctx(gewoneA, A), r.id)).not.toBeNull();
    await wijzigLogboekitem(await ctx(gewoneA2, A), r.id, { titel: "Eerst gewoon", vertrouwelijk: true });
    expect(await haalLogboekitem(await ctx(gewoneA, A), r.id)).toBeNull();
    await wijzigLogboekitem(await ctx(adminA, A), r.id, { titel: "Eerst gewoon", vertrouwelijk: false });
    expect(await haalLogboekitem(await ctx(gewoneA, A), r.id)).not.toBeNull();
  });

  it("zoeken vindt enkel items binnen het actieve bedrijf", async () => {
    await maakLogboekitem(await ctx(adminB, B), { titel: "Heftruck in B" });
    const inA = await lijstLogboek(await ctx(adminA, A), { zoek: "heftruck" });
    expect(inA.map((i) => i.titel)).toEqual(["Bijna-ongeval heftruck"]);
    const inB = await lijstLogboek(await ctx(adminB, B), { zoek: "heftruck" });
    expect(inB.map((i) => i.titel)).toEqual(["Heftruck in B"]);
    // Een item van A openen vanuit B lukt niet.
    expect(await haalLogboekitem(await ctx(adminB, B), inA[0].id)).toBeNull();
  });

  it("zoeken in tekst, op nummer en met filters; % en _ worden letterlijk gezocht", async () => {
    const a = await ctx(adminA, A);
    expect((await lijstLogboek(a, { zoek: "opzij" })).length).toBe(1);
    const eerste = (await lijstLogboek(a, { zoek: "kabel" }))[0];
    const nr = logboekNummer(eerste);
    expect((await lijstLogboek(a, { zoek: nr })).map((i) => i.id)).toEqual([eerste.id]);
    expect((await lijstLogboek(a, { zoek: nr.slice(3).replace(/-0+/, "-") })).map((i) => i.id)).toEqual([eerste.id]);
    expect((await lijstLogboek(a, { categorie: "incident" })).length).toBe(1);
    expect((await lijstLogboek(a, { categorie: "geen" })).every((i) => i.categorie === null)).toBe(true);
    expect((await lijstLogboek(a, { status: "verwerkt" })).length).toBe(0);
    expect((await lijstLogboek(a, { zoek: "%" })).length).toBe(0);
    expect((await lijstLogboek(a, { enkelEigen: true })).length).toBe(0);
  });

  it("auteur vult eigen item aan; een andere gebruiker niet; verwerker wel", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Eerste versie" });
    await wijzigLogboekitem(await ctx(gewoneA, A), r.id, { titel: "Tweede versie", tekst: "Meer uitleg", categorie: "vaststelling" });
    expect((await haalLogboekitem(await ctx(gewoneA, A), r.id))?.titel).toBe("Tweede versie");
    await expect(wijzigLogboekitem(await ctx(gewoneA2, A), r.id, { titel: "Kaping" })).rejects.toThrow(/niet aanvullen/);
    await wijzigLogboekitem(await ctx(prevA, A), r.id, { titel: "Derde versie" });
    const item = await haalLogboekitem(await ctx(adminA, A), r.id);
    expect(item?.titel).toBe("Derde versie");
    expect(item?.gewijzigdDoorNaam).toBe("PrevA");
    await expect(wijzigLogboekitem(await ctx(adminB, B), r.id, { titel: "Ander bedrijf" })).rejects.toThrow(/Onbekend/);
    await expect(wijzigLogboekitem(await ctx(gewoneA, A), r.id, { titel: "" })).rejects.toThrow(/titel/);
  });

  it("de auteur kan niet meer aanvullen zodra het item in verwerking is", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Wordt verwerkt" });
    await c`update logboekitem set status = 'in_verwerking' where id = ${r.id}`;
    await expect(wijzigLogboekitem(await ctx(gewoneA, A), r.id, { titel: "Nog snel wijzigen" })).rejects.toThrow(/verwerk/);
    expect((await haalLogboekitem(await ctx(gewoneA, A), r.id))?.magAanvullen).toBe(false);
  });

  it("wijzigingen komen in het technisch activiteitenlog, met oud en nieuw", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Voor log" });
    await wijzigLogboekitem(await ctx(gewoneA, A), r.id, { titel: "Na log" });
    const log = await c`select gebruiker_id, handeling, wijzigingen from activiteit_log
      where tabel = 'logboekitem' and object_id = ${r.id} order by id`;
    expect(log.map((l) => l.handeling)).toEqual(["toegevoegd", "gewijzigd"]);
    expect(log[1].gebruiker_id).toBe(gewoneA.id);
    expect(log[1].wijzigingen).toEqual({ titel: { oud: "Voor log", nieuw: "Na log" } });
  });

  it("nummer, registratie en auteur kunnen niet gewijzigd worden; verwijderen kan niet", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Vast" });
    await expect(c`update logboekitem set volgnummer = 999 where id = ${r.id}`).rejects.toThrow(/niet gewijzigd/);
    await expect(c`update logboekitem set aangemaakt_door = ${gewoneA2.id} where id = ${r.id}`).rejects.toThrow(/niet gewijzigd/);
    await expect(c.begin(async (tx) => {
      await tx`set local role kis_app`;
      await tx`select set_config('kis.bedrijf_id', ${A}, true)`;
      await tx`delete from logboekitem where id = ${r.id}`;
    })).rejects.toThrow(/permission denied/);
  });

  it("rijbeveiliging: zonder of met ander bedrijf in de context geen logboekitems", async () => {
    const n = await c.begin(async (tx) => {
      await tx`set local role kis_app`;
      await tx`select set_config('kis.bedrijf_id', ${B}, true)`;
      return tx`select titel from logboekitem`;
    });
    expect(n.every((r) => r.titel.includes("B"))).toBe(true);
    await expect(c.begin(async (tx) => {
      await tx`set local role kis_app`;
      await tx`select set_config('kis.bedrijf_id', ${B}, true)`;
      await tx`insert into logboekitem (bedrijf_id, jaar, volgnummer, titel, aangemaakt_door, gewijzigd_door)
        values (${A}, 0, 0, 'binnensmokkelen', ${adminB.id}, ${adminB.id})`;
    })).rejects.toThrow(/row-level security/);
  });

  it("bijlagen toevoegen en loskoppelen; de melder opent ook een bijlage die een verwerker toevoegde", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Foto volgt" });
    await voegBijlagenToe(await ctx(prevA, A), r.id, [{ naam: "door-verwerker.pdf", inhoud: PDF }]);
    let item = await haalLogboekitem(await ctx(gewoneA, A), r.id);
    expect(item?.bijlagen.map((b) => b.naam)).toEqual(["door-verwerker.pdf"]);
    const bestandId = item!.bijlagen[0].bestandId;
    expect(await bestandVoorDownload(await ctx(gewoneA, A), bestandId)).not.toBeNull();
    // Een gewoon (niet-vertrouwelijk) item: ook een collega kan de bijlage openen.
    expect(await bestandVoorDownload(await ctx(gewoneA2, A), bestandId)).not.toBeNull();

    await verwijderBijlage(await ctx(gewoneA, A), r.id, item!.bijlagen[0].gebruikId);
    item = await haalLogboekitem(await ctx(gewoneA, A), r.id);
    expect(item?.bijlagen).toEqual([]);
    // Losgekoppeld: niet meer te openen voor de melder, het bestand zelf blijft bewaard.
    expect(await bestandVoorDownload(await ctx(gewoneA, A), bestandId)).toBeNull();
    expect(await bestandVoorDownload(await ctx(prevA, A), bestandId)).not.toBeNull();
  });

  it("een andere gebruiker kan geen bijlage toevoegen aan andermans item; niets wordt opgeslagen", async () => {
    const r = await maakLogboekitem(await ctx(gewoneA, A), { titel: "Van A" });
    const voor = await aantal("select count(*) n from bestand");
    await expect(voegBijlagenToe(await ctx(gewoneA2, A), r.id, [{ naam: "x.png", inhoud: PNG }])).rejects.toThrow(/niet aanvullen/);
    expect(await aantal("select count(*) n from bestand")).toBe(voor);
  });
});
