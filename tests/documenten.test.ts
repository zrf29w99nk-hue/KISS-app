/**
 * Stap 6: documenten met versies en de basis van de bibliotheek.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import { kenToegangToe, KisFout, laadBedrijfsContext, maakBedrijf, type BedrijfsContext, type Gebruiker } from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import { bestandVoorDownload, verwijderBestand } from "../src/kern/bestanden";
import { heeftRecht, ROLLEN } from "../src/kern/rechten";
import {
  controleerDocument, documentNummer, documentStatus, teHerzien, versieRol,
} from "../src/kern/document-regels";
import {
  documentenVanHoofdstuk, haalDocument, laatVervallen, lijstDocumenten, maakDocument, maakVersieDefinitief,
  neemOpnieuwInGebruik, schrapConcept, voegVersieToe, wijzigDocument,
} from "../src/kern/documenten";

const pdf = (t: string) => new TextEncoder().encode(`%PDF-1.4\n${t}\n%%EOF`);
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

describe("documentregels zonder databank", () => {
  it("titel verplicht, soort en hoofdstuk uit de vaste lijst", () => {
    expect(() => controleerDocument({ titel: "  " })).toThrow(/titel/);
    expect(controleerDocument({ titel: " Procedure  brand " })).toMatchObject({ titel: "Procedure brand", soort: "andere", hoofdstuk: "bibliotheek", vertrouwelijk: false, herzienTegen: null });
    expect(() => controleerDocument({ titel: "x", soort: "geheim" })).toThrow(/soort/);
    expect(() => controleerDocument({ titel: "x", hoofdstuk: "audit" })).toThrow(/hoofdstuk/);
    expect(() => controleerDocument({ titel: "x", herzienTegen: "31/12/2027" })).toThrow(/datum/);
  });

  it("nummer, status en rol van een versie", () => {
    expect(documentNummer({ jaar: 2026, volgnummer: 7 })).toBe("DOC-2026-0007");
    expect(documentStatus({ vervallenOp: null, geldendeVersie: null })).toBe("concept");
    expect(documentStatus({ vervallenOp: null, geldendeVersie: 2 })).toBe("geldig");
    expect(documentStatus({ vervallenOp: new Date(), geldendeVersie: 2 })).toBe("vervallen");
    expect(versieRol({ status: "definitief", versienummer: 2 }, 2)).toBe("Geldende versie");
    expect(versieRol({ status: "definitief", versienummer: 1 }, 2)).toBe("Vervangen");
    expect(versieRol({ status: "concept", versienummer: 3 }, 2)).toBe("Concept");
    expect(teHerzien("2026-12-01", "2026-12-14")).toBe(true);
    expect(teHerzien(null, "2026-12-14")).toBe(false);
  });

  it("iedereen leest de bibliotheek; beheren enkel admin, consultant en preventiemedewerker", () => {
    for (const rol of ROLLEN) {
      expect(heeftRecht(rol, "bibliotheek.lezen")).toBe(true);
      expect(heeftRecht(rol, "bibliotheek.beheren")).toBe(rol !== "gebruiker");
    }
  });
});

/* ------------------------------------------------------------------ */

describe.skipIf(!metDatabank)("documenten en bibliotheek (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, adminA: Gebruiker, prevA: Gebruiker, gewoneA: Gebruiker, adminB: Gebruiker;
  let A: string, B: string;

  async function ctx(g: Gebruiker, bedrijfId: string): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  async function leesTekst(stroom: ReadableStream<Uint8Array>) {
    return new TextDecoder().decode(new Uint8Array(await new Response(stroom).arrayBuffer()));
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    map = await mkdtemp(path.join(tmpdir(), "kis-opslag-"));
    zetOpslag(new LokaleOpslag(map));
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    adminA = await maakTestAccount(c, "AdminA");
    prevA = await maakTestAccount(c, "PrevA");
    gewoneA = await maakTestAccount(c, "GewoneA");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "bedrijfsadmin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "bedrijfsadmin" } })).bedrijfId;
    const a = await ctx(adminA, A);
    await kenToegangToe(a, { email: prevA.email, rol: "preventiemedewerker" });
    await kenToegangToe(a, { email: gewoneA.email, rol: "gebruiker" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("zonder titel of zonder bestand wordt niets bewaard; een gewone gebruiker kan niet opladen", async () => {
    const p = await ctx(prevA, A);
    await expect(maakDocument(p, { titel: "" }, { naam: "a.pdf", inhoud: pdf("x") })).rejects.toThrow(/titel/);
    await expect(maakDocument(p, { titel: "Zonder bestand" }, null)).rejects.toThrow(/bestand/);
    await expect(maakDocument(await ctx(gewoneA, A), { titel: "Mag niet" }, { naam: "a.pdf", inhoud: pdf("x") })).rejects.toThrow();
    const [{ n }] = await c`select count(*)::int as n from bestand where bedrijf_id = ${A}`;
    expect(n).toBe(0);
  });

  it("versies: concept → definitief, oudere definitieve versie blijft raadpleegbaar", async () => {
    const p = await ctx(prevA, A);
    const g = await ctx(gewoneA, A);
    const d = await maakDocument(p, { titel: "Procedure werken op hoogte", soort: "procedure" }, { naam: "hoogte-v1.pdf", inhoud: pdf("versie 1") });
    expect(d.nummer).toMatch(/^DOC-\d{4}-0001$/);

    // Concept: gewone gebruiker ziet het document niet.
    expect(await haalDocument(g, d.id)).toBeNull();
    expect((await lijstDocumenten(g)).map((x) => x.id)).not.toContain(d.id);
    let doc = await haalDocument(p, d.id);
    expect(doc?.status).toBe("concept");
    expect(doc?.versies.map((v) => [v.versienummer, v.status])).toEqual([[1, "concept"]]);

    await maakVersieDefinitief(p, doc!.versies[0].id);
    // Tweede concept naast een bestaand concept kan niet.
    await voegVersieToe(p, d.id, { naam: "hoogte-v2.pdf", inhoud: pdf("versie 2") }, { wijziging: "Ladders toegevoegd" });
    await expect(voegVersieToe(p, d.id, { naam: "hoogte-v3.pdf", inhoud: pdf("versie 3") })).rejects.toThrow(/concept/);

    // Gewone gebruiker: enkel de definitieve versie 1, het concept blijft onzichtbaar.
    let zicht = await haalDocument(g, d.id);
    expect(zicht?.versies.map((v) => v.versienummer)).toEqual([1]);
    expect((await lijstDocumenten(g)).find((x) => x.id === d.id)?.openConcept).toBe(false);

    doc = await haalDocument(p, d.id);
    const v2 = doc!.versies.find((v) => v.versienummer === 2)!;
    await maakVersieDefinitief(p, v2.id);
    doc = await haalDocument(p, d.id);
    expect(doc?.geldendeVersie).toBe(2);
    expect(doc?.versies.map((v) => [v.versienummer, v.status])).toEqual([[2, "definitief"], [1, "definitief"]]);
    expect(doc?.versies[0].titelVastgesteld).toBe("Procedure werken op hoogte");

    // Oudere versie blijft te openen, met haar eigen inhoud.
    zicht = await haalDocument(g, d.id);
    const v1 = zicht!.versies.find((v) => v.versienummer === 1)!;
    const dl = await bestandVoorDownload(g, v1.bestandId);
    expect(await leesTekst(dl!.stroom)).toContain("versie 1");
  });

  it("een definitieve versie kan nooit meer wijzigen, ook niet rechtstreeks in de databank", async () => {
    const p = await ctx(prevA, A);
    const d = await maakDocument(p, { titel: "Noodplan" }, { naam: "noodplan.pdf", inhoud: pdf("plan") }, { definitief: true });
    const doc = await haalDocument(p, d.id);
    const v = doc!.versies[0];
    expect(v.status).toBe("definitief");
    await expect(schrapConcept(p, v.id)).rejects.toThrow(KisFout);
    await expect(c`update document_versie set wijziging = 'stiekem' where id = ${v.id}`).rejects.toThrow(/KIS_VERSIE_VASTGESTELD/);
    await expect(c`update document_versie set status = 'concept', definitief_op = null, definitief_door = null, titel_vastgesteld = null where id = ${v.id}`)
      .rejects.toThrow(/KIS_VERSIE_VASTGESTELD/);
    // Het bestand kan niet verwijderd of losgekoppeld worden.
    await expect(verwijderBestand(await ctx(adminA, A), v.bestandId)).rejects.toThrow(/gebruikt/);
    await expect(c`update bestand_gebruik set beeindigd_op = now(), beeindigd_door = ${adminA.id} where eigenaar_id = ${v.id}`)
      .rejects.toThrow(/KIS_VERSIE_VASTGESTELD/);
    // Titel later wijzigen verandert de vastgestelde titel van de versie niet.
    await wijzigDocument(p, d.id, { titel: "Intern noodplan" });
    const na = await haalDocument(p, d.id);
    expect(na?.titel).toBe("Intern noodplan");
    expect(na?.versies[0].titelVastgesteld).toBe("Noodplan");
  });

  it("concept schrappen: blijft in de historiek voor beheerders, het bestand komt vrij", async () => {
    const p = await ctx(prevA, A);
    const d = await maakDocument(p, { titel: "Toolbox valgevaar" }, { naam: "toolbox.docx", inhoud: DOCX });
    const doc = await haalDocument(p, d.id);
    await schrapConcept(p, doc!.versies[0].id);
    const na = await haalDocument(p, d.id);
    expect(na?.versies.map((v) => v.status)).toEqual(["geschrapt"]);
    expect(na?.status).toBe("concept");
    await verwijderBestand(p, na!.versies[0].bestandId); // geen gebruik meer: lukt
  });

  it("vervallen: alleen-lezen, onzichtbaar voor gewone gebruikers, en opnieuw in gebruik te nemen", async () => {
    const p = await ctx(prevA, A);
    const g = await ctx(gewoneA, A);
    const d = await maakDocument(p, { titel: "Oude werkinstructie", soort: "instructie" }, { naam: "wi.pdf", inhoud: pdf("wi") }, { definitief: true });
    const bestandId = (await haalDocument(p, d.id))!.versies[0].bestandId;
    expect(await bestandVoorDownload(g, bestandId)).not.toBeNull();

    await voegVersieToe(p, d.id, { naam: "wi2.pdf", inhoud: pdf("wi2") });
    await expect(laatVervallen(p, d.id, "Vervangen door nieuwe machine")).rejects.toThrow(/concept/);
    const concept = (await haalDocument(p, d.id))!.versies.find((v) => v.status === "concept")!;
    await schrapConcept(p, concept.id);
    await laatVervallen(p, d.id, "Vervangen door nieuwe machine");

    expect(await haalDocument(g, d.id)).toBeNull();
    expect(await bestandVoorDownload(g, bestandId)).toBeNull();
    expect((await lijstDocumenten(p)).map((x) => x.id)).not.toContain(d.id);
    expect((await lijstDocumenten(p, { status: "vervallen" })).map((x) => x.id)).toContain(d.id);
    await expect(wijzigDocument(p, d.id, { titel: "Nieuw" })).rejects.toThrow(/vervallen/);
    await expect(voegVersieToe(p, d.id, { naam: "wi3.pdf", inhoud: pdf("wi3") })).rejects.toThrow(/vervallen/);

    await neemOpnieuwInGebruik(p, d.id);
    expect((await haalDocument(g, d.id))?.status).toBe("geldig");
  });

  it("vertrouwelijk document: enkel beheerders zien het, ook het bestand niet via een link", async () => {
    const p = await ctx(prevA, A);
    const g = await ctx(gewoneA, A);
    const d = await maakDocument(p, { titel: "Risicoanalyse psychosociale aspecten", soort: "risicoanalyse", vertrouwelijk: true },
      { naam: "rapsy.pdf", inhoud: pdf("vertrouwelijk") }, { definitief: true });
    const bestandId = (await haalDocument(p, d.id))!.versies[0].bestandId;
    expect(await haalDocument(g, d.id)).toBeNull();
    expect(await bestandVoorDownload(g, bestandId)).toBeNull();
    expect((await lijstDocumenten(g, { zoek: "psychosociale" }))).toHaveLength(0);
    expect((await lijstDocumenten(p, { zoek: "psychosociale" }))).toHaveLength(1);
  });

  it("basisdocument: bibliotheek en bedrijfsprofiel tonen aantoonbaar hetzelfde document en dezelfde versie", async () => {
    const a = await ctx(adminA, A);
    const g = await ctx(gewoneA, A);
    const d = await maakDocument(a, { titel: "Arbeidsreglement", soort: "andere", hoofdstuk: "bedrijfsprofiel" },
      { naam: "arbeidsreglement.pdf", inhoud: pdf("AR") }, { definitief: true });
    const uitProfiel = (await documentenVanHoofdstuk(g, "bedrijfsprofiel")).find((x) => x.id === d.id);
    const uitBibliotheek = (await lijstDocumenten(g, { weergave: "alles" })).find((x) => x.id === d.id);
    expect(uitProfiel).toBeDefined();
    expect(uitProfiel).toEqual(uitBibliotheek);
    // Eén rij in de databank, geen kopie.
    const [{ n }] = await c`select count(*)::int as n from document where titel = 'Arbeidsreglement'`;
    expect(n).toBe(1);
    // Nieuwe versie: overal tegelijk zichtbaar.
    await voegVersieToe(a, d.id, { naam: "ar2.pdf", inhoud: pdf("AR2") }, { definitief: true });
    expect((await documentenVanHoofdstuk(g, "bedrijfsprofiel")).find((x) => x.id === d.id)?.geldendeVersie).toBe(2);
  });

  it("sjablonen apart van documenten; zoeken op nummer", async () => {
    const p = await ctx(prevA, A);
    const s = await maakDocument(p, { titel: "Blanco inspectieformulier", soort: "sjabloon" }, { naam: "sjabloon.docx", inhoud: DOCX }, { definitief: true });
    expect((await lijstDocumenten(p, { weergave: "sjablonen" })).map((x) => x.id)).toEqual([s.id]);
    expect((await lijstDocumenten(p)).map((x) => x.id)).not.toContain(s.id);
    const [jaar, nr] = s.nummer.split("-").slice(1);
    expect((await lijstDocumenten(p, { zoek: `${jaar}-${Number(nr)}`, weergave: "alles" })).map((x) => x.id)).toEqual([s.id]);
  });

  it("strikte scheiding: bedrijf B ziet niets van A, ook niet via id of bestandslink", async () => {
    const p = await ctx(prevA, A);
    const b = await ctx(adminB, B);
    const d = await maakDocument(p, { titel: "Geheim van A" }, { naam: "a.pdf", inhoud: pdf("A") }, { definitief: true });
    const bestandId = (await haalDocument(p, d.id))!.versies[0].bestandId;
    expect(await haalDocument(b, d.id)).toBeNull();
    expect(await bestandVoorDownload(b, bestandId)).toBeNull();
    expect(await lijstDocumenten(b, { weergave: "alles" })).toHaveLength(0);
    await expect(wijzigDocument(b, d.id, { titel: "Overgenomen" })).rejects.toThrow(/Onbekend/);
    await expect(voegVersieToe(b, d.id, { naam: "b.pdf", inhoud: pdf("B") })).rejects.toThrow(/Onbekend/);
    // Nummering per bedrijf: B begint opnieuw bij 1.
    const db = await maakDocument(b, { titel: "Eerste van B" }, { naam: "b.pdf", inhoud: pdf("B") });
    expect(db.nummer).toMatch(/-0001$/);
  });

  it("activiteitenlog registreert documenten en versies; nummer en versienummer zijn onveranderlijk", async () => {
    const p = await ctx(prevA, A);
    const d = await maakDocument(p, { titel: "Logtest" }, { naam: "l.pdf", inhoud: pdf("l") });
    const [{ n }] = await c`select count(*)::int as n from activiteit_log where tabel in ('document', 'document_versie') and bedrijf_id = ${A}`;
    expect(n).toBeGreaterThan(0);
    await expect(c`update document set volgnummer = 99 where id = ${d.id}`).rejects.toThrow(/Nummer/);
    await expect(c`update document_versie set versienummer = 9 where document_id = ${d.id}`).rejects.toThrow(/Nummer/);
    await expect(c`set role kis_app; delete from document where id = ${d.id}`).rejects.toThrow();
    await c`reset role`;
  });
});
