/**
 * Bestandsopslag: privé per bedrijf, rechtencontrole bij elke download, en
 * geen verwijdering zolang een te bewaren onderdeel het bestand gebruikt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { metBedrijf, sluitDb } from "../src/db";
import { bestand } from "../src/db/schema";
import { kenToegangToe, KisFout, laadBedrijfsContext, maakBedrijf, type BedrijfsContext, type Gebruiker } from "../src/kern/toegang";
import { LokaleOpslag, zetOpslag } from "../src/kern/opslag";
import {
  beeindigGebruik, bepaalType, bestandVoorDownload, laadBestandOp, lijstBestanden, magFysiekVerwijderdWorden,
  registreerGebruik, schoneNaam, verwijderBestand,
} from "../src/kern/bestanden";

const PDF = new TextEncoder().encode("%PDF-1.4\ntestinhoud\n%%EOF");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function leesStroom(s: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(s).arrayBuffer());
}

describe("bestandstypes en namen", () => {
  it("bepaalt het type op basis van extensie én inhoud", () => {
    expect(bepaalType("verslag.PDF", PDF)).toBe("application/pdf");
    expect(bepaalType("foto.png", PNG)).toBe("image/png");
    expect(() => bepaalType("script.html", PDF)).toThrow(KisFout);
    expect(() => bepaalType("vals.pdf", new TextEncoder().encode("<html>"))).toThrow(/past niet/);
    expect(() => bepaalType("zonder-extensie", PDF)).toThrow(KisFout);
  });

  it("maakt bestandsnamen veilig", () => {
    expect(schoneNaam("../../etc/passwd")).toBe("passwd");
    expect(schoneNaam("C:\\map\\foto 1.jpg")).toBe("foto 1.jpg");
    expect(schoneNaam('a"b<c>.pdf')).toBe("a_b_c_.pdf");
    expect(schoneNaam("")).toBe("bestand");
  });
});

describe.skipIf(!metDatabank)("bestandsopslag (databank)", () => {
  let c: postgres.Sql;
  let map: string;
  let beheerder: Gebruiker, adminA: Gebruiker, gewoneA: Gebruiker, gewoneA2: Gebruiker, adminB: Gebruiker;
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
    gewoneA2 = await maakTestAccount(c, "GewoneA2");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: adminA.email, rol: "bedrijfsadmin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "bedrijfsadmin" } })).bedrijfId;
    await kenToegangToe(await ctx(adminA, A), { email: gewoneA.email, rol: "gebruiker" });
    await kenToegangToe(await ctx(adminA, A), { email: gewoneA2.email, rol: "gebruiker" });
  });

  afterAll(async () => { zetOpslag(undefined); await rm(map, { recursive: true, force: true }); await c?.end(); await sluitDb(); });

  it("opladen en terug openen geeft exact dezelfde inhoud; de opslag bevat geen bestandsnaam", async () => {
    const id = await laadBestandOp(await ctx(gewoneA, A), { naam: "Verslag werf 12.pdf", inhoud: PDF });
    const d = await bestandVoorDownload(await ctx(gewoneA, A), id);
    expect(d?.naam).toBe("Verslag werf 12.pdf");
    expect(d?.mimeType).toBe("application/pdf");
    expect(await leesStroom(d!.stroom)).toEqual(PDF);
    const bedrijfsmappen = await readdir(map);
    expect(bedrijfsmappen).toEqual([A]);
    const [r] = await c`select opslag_sleutel, sha256 from bestand where id = ${id}`;
    expect(r.opslag_sleutel).not.toContain("Verslag");
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("een bestandslink werkt niet voor iemand van een ander bedrijf of zonder recht", async () => {
    const id = await laadBestandOp(await ctx(gewoneA, A), { naam: "foto.png", inhoud: PNG });
    expect(await bestandVoorDownload(await ctx(adminB, B), id)).toBeNull();     // ander bedrijf
    expect(await bestandVoorDownload(await ctx(gewoneA2, A), id)).toBeNull();   // collega zonder recht
    expect(await bestandVoorDownload(await ctx(adminA, A), id)).not.toBeNull(); // beheerder wel
    expect(await bestandVoorDownload(await ctx(adminA, A), "geen-uuid")).toBeNull();
    // Ook de databank toont het bestand niet binnen bedrijf B.
    const rijen = await metBedrijf(adminB.id, B, (tx) => tx.select().from(bestand));
    expect(rijen).toEqual([]);
    // Lijst: een gewone gebruiker ziet enkel eigen bestanden.
    expect((await lijstBestanden(await ctx(gewoneA2, A))).length).toBe(0);
    expect((await lijstBestanden(await ctx(adminB, B))).length).toBe(0);
  });

  it("een bestand van bedrijf A kan niet gekoppeld worden in bedrijf B", async () => {
    const id = await laadBestandOp(await ctx(adminA, A), { naam: "a.pdf", inhoud: PDF });
    await expect(registreerGebruik(await ctx(adminB, B), id, "test", "x")).rejects.toThrow(KisFout);
    await expect(metBedrijf(adminB.id, B, (tx) =>
      tx.execute(sql`insert into bestand_gebruik (bedrijf_id, bestand_id, eigenaar_type, eigenaar_id, toegevoegd_door)
                     values (${B}, ${id}, 'test', 'x', ${adminB.id})`))).rejects.toThrow();
  });

  it("een gebruikt bestand kan niet verwijderd worden; na beëindigen van het gebruik wel (enkel gemarkeerd)", async () => {
    const a = await ctx(adminA, A);
    const id = await laadBestandOp(a, { naam: "bijlage.pdf", inhoud: PDF });
    const gebruik = await registreerGebruik(a, id, "dossier", "D-1");
    await expect(verwijderBestand(a, id)).rejects.toThrow(/nog gebruikt/);
    expect(await magFysiekVerwijderdWorden(a, id)).toBe(false);
    // Ook rechtstreeks in de databank geweigerd, ook voor fysiek verwijderen.
    await expect(c`update bestand set fysiek_verwijderd_op = now() where id = ${id}`).rejects.toThrow(/KIS_BESTAND_IN_GEBRUIK/);

    await beeindigGebruik(a, gebruik);
    expect(await magFysiekVerwijderdWorden(a, id)).toBe(true);
    await verwijderBestand(a, id);
    const [r] = await c`select verwijderd_op, verwijderd_door from bestand where id = ${id}`;
    expect(r.verwijderd_op).not.toBeNull();
    expect(r.verwijderd_door).toBe(adminA.id);
    // Inhoud blijft bewaard en is voor de beheerder nog te openen.
    const d = await bestandVoorDownload(a, id);
    expect(await leesStroom(d!.stroom)).toEqual(PDF);
    // Een verwijderd bestand kan niet opnieuw gekoppeld worden.
    await expect(registreerGebruik(a, id, "dossier", "D-2")).rejects.toThrow(/verwijderd/);
  });

  it("de inhoud van een bestand is onveranderlijk en de app kan niets wissen", async () => {
    const a = await ctx(adminA, A);
    const id = await laadBestandOp(a, { naam: "x.pdf", inhoud: PDF });
    await expect(c`update bestand set sha256 = 'vals' where id = ${id}`).rejects.toThrow(/inhoud/);
    await expect(metBedrijf(adminA.id, A, (tx) => tx.execute(sql`delete from bestand where id = ${id}`))).rejects.toThrow();
  });

  it("een gewone gebruiker kan andermans bestand niet verwijderen", async () => {
    const id = await laadBestandOp(await ctx(gewoneA, A), { naam: "mijn.pdf", inhoud: PDF });
    await expect(verwijderBestand(await ctx(gewoneA2, A), id)).rejects.toThrow(KisFout);
    await verwijderBestand(await ctx(gewoneA, A), id);
    // Na verwijderen kan de gebruiker het zelf niet meer openen (de beheerder wel).
    expect(await bestandVoorDownload(await ctx(gewoneA, A), id)).toBeNull();
  });

  it("weigert lege, te grote en verkeerde bestanden en verwijdert dan niets uit de opslag", async () => {
    const a = await ctx(adminA, A);
    await expect(laadBestandOp(a, { naam: "leeg.pdf", inhoud: new Uint8Array() })).rejects.toThrow(/leeg/);
    await expect(laadBestandOp(a, { naam: "groot.pdf", inhoud: new Uint8Array(25 * 1024 * 1024 + 1) })).rejects.toThrow(/te groot/);
    await expect(laadBestandOp(a, { naam: "x.exe", inhoud: PDF })).rejects.toThrow(/niet toegelaten/);
  });

  it("het activiteitenlog toont opladen, koppelen en verwijderen", async () => {
    const [n] = await c`select count(*)::int as n from activiteit_log where bedrijf_id = ${A} and tabel in ('bestand', 'bestand_gebruik')`;
    expect(n.n).toBeGreaterThanOrEqual(8);
    const [v] = await c`select count(*)::int as n from activiteit_log where tabel = 'bestand' and wijzigingen ? 'verwijderd_op'`;
    expect(v.n).toBeGreaterThanOrEqual(2);
  });
});
