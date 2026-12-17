/**
 * Interne audit: compliance audit (BESLIST Rob, 16/12/2026).
 * Cyclus concept -> geopend -> afgesloten -> nieuw concept, heropenen met reden,
 * NOK zonder actie blokkeert, NOK -> actie met herkomst, centrale checklijst met versies.
 * Testgegevens zijn verzonnen; geen klantgegevens.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { bereidDatabankVoor, maakTestAccount, metDatabank } from "./hulp";
import { sluitDb } from "../src/db";
import {
  GeenToegang, kenToegangToe, KisFout, laadBedrijfsContext, maakBedrijf, moduleBeschikbaar, type BedrijfsContext, type Gebruiker,
  zetModuleNiveaus,
} from "../src/kern/toegang";
import { berekenRechten } from "../src/kern/rechten";
import {
  beoordeelEis, bevestigVorigResultaat, haalAfsluiting, haalAudit, heropenAudit, koppelActieAanEis, koppelDocumentAanEis, koppelLogboekAanEis,
  lijstAudits, lijstEigenEisen, maakActieUitEis, maakEigenEis, neemAuditActiesOpInPlan, ontkoppelVanEis, openAudit, sluitAuditAf, startAudit,
  verwijderVrijeVaststelling, voegVrijeVaststellingToe, wijzigAuditGegevens, zetEigenEisActief,
} from "../src/kern/audit";
import {
  haalChecklijstVersie, lijstChecklijstVersies, nieuweChecklijstVersie, publiceerChecklijstVersie, verwijderChecklijstEis, voegChecklijstEisToe,
} from "../src/kern/checklijst";
import { actieKeuzes, haalActie, lijstActies, schrapActie } from "../src/kern/acties";
import { haalPlan, maakPlan } from "../src/kern/plannen";
import { maakDocument } from "../src/kern/documenten";
import { maakLogboekitem } from "../src/kern/logboek";
import { afsluitBlokkades, auditNummer, controleerBeoordeling, controleerEis, percentageConform, tel, telPerBoek } from "../src/kern/audit-regels";
import { vandaagInBelgie } from "../src/kern/actie-regels";

describe("regels interne audit zonder databank", () => {
  it("nummer, beoordeling en eis", () => {
    expect(auditNummer({ jaar: 2026, volgnummer: 3 })).toBe("AUD-2026-0003");
    expect(controleerBeoordeling({ resultaat: "nok", vaststelling: " Geen register " })).toEqual({ resultaat: "nok", vaststelling: "Geen register" });
    expect(() => controleerBeoordeling({ resultaat: "misschien" })).toThrow(KisFout);
    expect(controleerEis({ categorie: "Brand", eis: "Blustoestellen gekeurd" }).boek).toBe("andere");
    expect(() => controleerEis({ boek: "XI", categorie: "x", eis: "y" })).toThrow(/boek/);
    expect(() => controleerEis({ boek: "I", categorie: "", eis: "y" })).toThrow(KisFout);
  });

  it("percentage conform = OK / (OK + NOK); NVT en vervallen tellen niet mee", () => {
    expect(percentageConform({ ok: 3, nok: 1 })).toBe(75);
    expect(percentageConform({ ok: 0, nok: 0 })).toBeNull();
    const t = tel([{ resultaat: "ok", vervallen: false }, { resultaat: "nok", vervallen: false }, { resultaat: "nvt", vervallen: false },
      { resultaat: null, vervallen: false }, { resultaat: null, vervallen: true }]);
    expect(t).toMatchObject({ ok: 1, nok: 1, nvt: 1, open: 1, vervallen: 1, totaal: 4, percentage: 50 });
    const p = telPerBoek([{ boek: "III", resultaat: "ok", vervallen: false }, { boek: "I", resultaat: "nok", vervallen: false }]);
    expect(p.boeken.map((b) => b.boek)).toEqual(["I", "III"]);
    expect(p.totaal.percentage).toBe(50);
  });

  it("afsluitblokkades: onbeoordeeld en NOK zonder actie; NVT zonder reden blokkeert niet", () => {
    const b = afsluitBlokkades([
      { id: "1", resultaat: null, vervallen: false, acties: 0, label: "a" },
      { id: "2", resultaat: "nok", vervallen: false, acties: 0, label: "b" },
      { id: "3", resultaat: "nok", vervallen: false, acties: 1, label: "c" },
      { id: "4", resultaat: "nvt", vervallen: false, acties: 0, label: "d" },
      { id: "5", resultaat: null, vervallen: true, acties: 0, label: "e" },
    ]);
    expect(b.onbeoordeeld.map((x) => x.id)).toEqual(["1"]);
    expect(b.nokZonderActie.map((x) => x.id)).toEqual(["2"]);
  });

  it("rechten: module audit zien/bewerken, eigen eisen enkel admin", () => {
    expect(berekenRechten("gebruiker", {})).toContain("audit.lezen");
    expect(berekenRechten("gebruiker", {})).not.toContain("audit.beheren");
    expect(berekenRechten("gebruiker", { audit: "bewerken" })).toContain("audit.beheren");
    expect(berekenRechten("gebruiker", { audit: "bewerken" })).not.toContain("audit.instellingen");
    expect(berekenRechten("admin", {})).toContain("audit.instellingen");
  });
});

describe.skipIf(!metDatabank)("interne audit (databank)", () => {
  let c: postgres.Sql;
  let beheerder: Gebruiker, admin: Gebruiker, auditor: Gebruiker, kijker: Gebruiker, adminB: Gebruiker;
  let A: string, B: string;
  let auditId: string;

  async function ctx(g: Gebruiker, bedrijfId = A): Promise<BedrijfsContext> {
    const x = await laadBedrijfsContext(g, bedrijfId);
    if (!x) throw new Error("geen context");
    return x;
  }

  beforeAll(async () => {
    c = await bereidDatabankVoor();
    beheerder = await maakTestAccount(c, "Beheerder", { kisBeheerder: true });
    admin = await maakTestAccount(c, "Admin");
    auditor = await maakTestAccount(c, "Auditor");
    kijker = await maakTestAccount(c, "Kijker");
    adminB = await maakTestAccount(c, "AdminB");
    A = (await maakBedrijf(beheerder.id, { naam: "Bedrijf A", beheerder: { email: admin.email, rol: "admin" } })).bedrijfId;
    B = (await maakBedrijf(beheerder.id, { naam: "Bedrijf B", beheerder: { email: adminB.email, rol: "admin" } })).bedrijfId;
    const a = await ctx(admin);
    for (const g of [auditor, kijker]) await kenToegangToe(a, { email: g.email, rol: "gebruiker" });
    // Antwoord 9: de auditor mag acties maken vanuit de audit, zonder bewerkrecht op GPP/JAP.
    await zetModuleNiveaus(a, auditor.id, { audit: "bewerken", "gpp-jap": "zien", logboek: "bewerken", bibliotheek: "zien" });
  });

  afterAll(async () => { await c?.end(); await sluitDb(); });

  it("basismodule; de centrale checklijst v1 heeft 104 eisen in boek I-X zonder verwijzingen naar portalen", async () => {
    expect(await moduleBeschikbaar(await ctx(kijker), "audit")).toBe(true);
    const r = await c`select count(*)::int as n, count(distinct boek)::int as boeken from checklijst_eis where versie_id = '00000000-0000-4000-8000-000000000001'`;
    expect(r[0]).toEqual({ n: 104, boeken: 10 });
    const verboden = await c`select code from checklijst_eis where eis || coalesce(actie_toelichting, '') || coalesce(actie_titel, '') ~* '(klantenzone|clb|offerte|@|academy)'`;
    expect(verboden.length).toBe(0);
  });

  it("eerste audit starten: concept met alle eisen; kijker mag niet; beoordelen kan nog niet", async () => {
    await expect(startAudit(await ctx(kijker), "compliance")).rejects.toBeInstanceOf(GeenToegang);
    await expect(startAudit(await ctx(auditor), "vca")).rejects.toThrow(/nog niet beschikbaar/);
    const r = await startAudit(await ctx(auditor), "compliance");
    expect(r.nummer).toMatch(/^AUD-\d{4}-0001$/);
    auditId = r.id;
    await expect(startAudit(await ctx(auditor), "compliance")).rejects.toThrow(/al een audit/);
    const d = (await haalAudit(await ctx(kijker), auditId))!;
    expect(d.status).toBe("concept");
    expect(d.vragen.length).toBe(104);
    expect(d.telling.totaal.open).toBe(104);
    await expect(beoordeelEis(await ctx(auditor), d.vragen[0].id, { resultaat: "ok" })).rejects.toThrow(/geopende audit/);
    // Ander bedrijf ziet niets.
    expect(await haalAudit(await ctx(adminB, B), auditId)).toBeNull();
    expect(await lijstAudits(await ctx(adminB, B))).toEqual([]);
  });

  it("eigen eis (admin) komt automatisch in het concept; uitgeschakeld = vervallen", async () => {
    await expect(maakEigenEis(await ctx(auditor), { boek: "III", categorie: "Klant", eis: "x" })).rejects.toBeInstanceOf(GeenToegang);
    await maakEigenEis(await ctx(admin), { boek: "III", categorie: "Klantvereiste", eis: "Bezoekers krijgen een veiligheidsinstructie" });
    await maakEigenEis(await ctx(admin), { boek: "andere", categorie: "Tijdelijk", eis: "Wordt uitgeschakeld" });
    const eigen = await lijstEigenEisen(await ctx(admin));
    expect(eigen.length).toBe(2);
    let d = (await haalAudit(await ctx(admin), auditId))!;
    expect(d.vragen.length).toBe(106);
    await zetEigenEisActief(await ctx(admin), eigen.find((e) => e.categorie === "Tijdelijk")!.id, false);
    d = (await haalAudit(await ctx(admin), auditId))!;
    expect(d.vragen.find((v) => v.categorie === "Tijdelijk")?.vervallen).toBe(true);
    expect(d.telling.totaal.totaal).toBe(105);
  });

  it("openen, beoordelen, NOK -> actie met herkomst zonder bewerkrecht op GPP/JAP", async () => {
    const au = await ctx(auditor);
    await wijzigAuditGegevens(au, auditId, { titel: "Compliance audit", auditoren: "Interne preventieadviseur" });
    await openAudit(au, auditId);
    const d = (await haalAudit(au, auditId))!;
    expect(d.status).toBe("geopend");
    const [v1, v2, v3] = d.vragen;
    await beoordeelEis(au, v1.id, { resultaat: "ok", vaststelling: "In orde" });
    await beoordeelEis(au, v2.id, { resultaat: "nok", vaststelling: "Ontbreekt" });
    await beoordeelEis(au, v3.id, { resultaat: "nvt" });
    // Plan meegeven vraagt bewerkrecht op GPP/JAP.
    await expect(maakActieUitEis(au, v2.id, { titel: "x" }, { planIds: ["00000000-0000-4000-8000-000000000009"] })).rejects.toBeInstanceOf(GeenToegang);
    const r = await maakActieUitEis(au, v2.id, { titel: v2.actieTitel ?? "Actie", omschrijving: v2.actieToelichting ?? "", prioriteit: "hoog" });
    expect(r.nummer).toMatch(/^ACT-/);
    const act = (await haalActie(await ctx(admin), r.id))!;
    expect(act.codexBoek).toBe(v2.boek);
    expect(act.geplandJaar).not.toBeNull();
    expect(act.bronnen[0]).toMatchObject({ bronType: "audit_vraag", nummer: d.nummer });
    expect(act.bronnen[0].tekst).toContain("Resultaat: NOK");
    const na = (await haalAudit(au, auditId))!;
    expect(na.vragen.find((v) => v.id === v2.id)?.acties.map((x) => x.id)).toEqual([r.id]);
    expect(na.telling.totaal.percentage).toBe(50);
  });

  it("afsluiten blokkeert bij onbeoordeelde eisen en bij een NOK zonder (niet-geschrapte) actie", async () => {
    const au = await ctx(auditor);
    await expect(sluitAuditAf(au, auditId, {})).rejects.toThrow(/nog niet beoordeeld/);
    // Alles beoordelen: rest OK, één extra NOK zonder actie.
    await c`update audit_vraag set resultaat = 'ok' where audit_id = ${auditId} and resultaat is null and not vervallen`;
    const d = (await haalAudit(au, auditId))!;
    const nok2 = d.vragen.find((v) => v.resultaat === "ok" && v.herkomst === "checklijst" && v.acties.length === 0 && v.id !== d.vragen[0].id)!;
    await beoordeelEis(au, nok2.id, { resultaat: "nok", vaststelling: "Niet aanwezig" });
    await expect(sluitAuditAf(au, auditId, {})).rejects.toThrow(/NOK heeft een actie nodig/);
    // Een geschrapte actie telt niet.
    const r = await maakActieUitEis(au, nok2.id, { titel: "Tijdelijke actie" });
    await schrapActie(await ctx(admin), r.id, "vergissing");
    await expect(sluitAuditAf(au, auditId, {})).rejects.toThrow(/NOK heeft een actie nodig/);
    // Koppelen aan een bestaande lopende actie volstaat.
    const bestaande = (await lijstActies(await ctx(admin)))[0];
    await koppelActieAanEis(au, nok2.id, bestaande.nummer);
    await expect(sluitAuditAf(au, auditId, { afgeslotenOp: "2099-01-01" })).rejects.toThrow(/toekomst/);
  });

  it("vrije vaststelling buiten de checklijst; document en logboekitem als info", async () => {
    const au = await ctx(auditor);
    const vid = await voegVrijeVaststellingToe(au, auditId, { boek: "III", categorie: "Brandpreventie", eis: "Nooduitgang geblokkeerd", resultaat: "nok" });
    const extra = await voegVrijeVaststellingToe(au, auditId, { boek: "andere", categorie: "Test", eis: "Weg ermee", resultaat: "nvt" });
    await verwijderVrijeVaststelling(au, extra);
    await maakActieUitEis(au, vid, { titel: "Nooduitgang vrijmaken", prioriteit: "hoog" });
    const doc = await maakDocument(await ctx(admin), { titel: "Evacuatieplan" }, { naam: "e.pdf", inhoud: new TextEncoder().encode("%PDF-1.4\nx\n%%EOF") });
    const d = (await haalAudit(au, auditId))!;
    const eerste = d.vragen[0];
    await koppelDocumentAanEis(await ctx(admin), eerste.id, doc.id);
    const item = await maakLogboekitem(au, { titel: "Melding nooduitgang" }, []);
    await koppelLogboekAanEis(au, vid, item.nummer);
    const na = (await haalAudit(au, auditId))!;
    expect((await haalAudit(await ctx(admin), auditId))!.vragen.find((v) => v.id === eerste.id)?.documenten[0]).toMatchObject({ zichtbaar: true, titel: "Evacuatieplan" });
    // De auditor ziet enkel geldende documenten; een concept toont enkel dat er een document is.
    expect(na.vragen.find((v) => v.id === eerste.id)?.documenten[0]).toMatchObject({ zichtbaar: false, titel: "Gekoppeld document" });
    expect(na.vragen.find((v) => v.id === vid)?.logboek[0]).toMatchObject({ zichtbaar: true, nummer: item.nummer });
    expect(na.vragen.find((v) => v.id === vid)?.herkomst).toBe("vrij");
  });

  it("afsluiten: momentopname, nieuw concept met vorig resultaat; afgesloten wijzigt niet", async () => {
    const au = await ctx(auditor);
    const r = await sluitAuditAf(au, auditId, { vermelding: "Besproken met de werkgever" });
    expect(r.versie).toBe(1);
    expect(r.opvolgerId).toBeTruthy();
    const d = (await haalAudit(au, auditId))!;
    expect(d.status).toBe("afgesloten");
    expect(d.afgeslotenOp).toBe(vandaagInBelgie());
    const f = (await haalAfsluiting(au, auditId, 1))!;
    const m = f.momentopname as { vragen: { resultaat: string; acties: unknown[] }[]; nummer: string };
    expect(m.nummer).toBe(d.nummer);
    expect(m.vragen.filter((v) => v.resultaat === "nok").every((v) => v.acties.length > 0)).toBe(true);
    await expect(beoordeelEis(au, d.vragen[0].id, { resultaat: "nok" })).rejects.toThrow(/afgesloten audit/);
    await expect(c`update audit_afsluiting set vermelding = 'x' where audit_id = ${auditId}`).rejects.toThrow();

    const n = (await haalAudit(au, r.opvolgerId!))!;
    expect(n.status).toBe("concept");
    expect(n.vorige?.id).toBe(auditId);
    // Vrije vaststelling gaat mee om opnieuw te beoordelen; uitgeschakelde eigen eis niet.
    expect(n.vragen.some((v) => v.herkomst === "vrij" && v.eis === "Nooduitgang geblokkeerd")).toBe(true);
    expect(n.vragen.some((v) => v.categorie === "Tijdelijk")).toBe(false);
    const nokVraag = n.vragen.find((v) => v.vorigResultaat === "nok" && v.herkomst === "checklijst")!;
    expect(nokVraag.vorigeActies.length).toBeGreaterThan(0);
    // Document van de vorige audit gaat mee als bewijs (verwijzing).
    expect(n.vragen[0].documenten.length).toBe(1);
    expect(n.vragen.every((v) => v.resultaat === null)).toBe(true);
  });

  it("heropenen met reden, opnieuw afsluiten = versie 2; concept volgt mee", async () => {
    const au = await ctx(auditor);
    await expect(heropenAudit(au, auditId, " ")).rejects.toThrow(/reden/);
    await heropenAudit(au, auditId, "Vaststelling vergeten");
    let d = (await haalAudit(au, auditId))!;
    expect(d.status).toBe("geopend");
    expect(d.historiek.some((h) => h.soort === "heropend" && h.toelichting === "Vaststelling vergeten")).toBe(true);
    const eis = d.vragen.find((v) => v.resultaat === "ok" && v.herkomst === "checklijst")!;
    await beoordeelEis(au, eis.id, { resultaat: "nvt", vaststelling: "Niet van toepassing" });
    const r = await sluitAuditAf(au, auditId, {});
    expect(r.versie).toBe(2);
    d = (await haalAudit(au, auditId))!;
    expect(d.afsluitingen.map((x) => x.versie)).toEqual([2, 1]);
    const n = (await haalAudit(au, r.opvolgerId!))!;
    expect(n.vragen.find((v) => v.sleutel === eis.sleutel)?.vorigResultaat).toBe("nvt");
    expect((await lijstAudits(au)).length).toBe(2);
  });

  it("vorig resultaat bevestigen per boek in het volgende concept na openen", async () => {
    const au = await ctx(auditor);
    const conceptId = (await lijstAudits(au)).find((x) => x.status === "concept")!.id;
    await openAudit(au, conceptId);
    const n = await bevestigVorigResultaat(au, conceptId, { boek: "II" });
    expect(n).toBe(11);
    const d = (await haalAudit(au, conceptId))!;
    expect(d.vragen.filter((v) => v.boek === "II").every((v) => v.resultaat !== null)).toBe(true);
    expect(d.vragen.filter((v) => v.boek === "I").every((v) => v.resultaat === null)).toBe(true);
    // Vorige audit kan nu niet meer heropend worden: de volgende is geopend.
    await expect(heropenAudit(au, auditId, "nog iets")).rejects.toThrow(/volgende audit/);
  });

  it("acties van de audit in een plan: vraagt bewerkrecht op GPP en JAP", async () => {
    const a = await ctx(admin);
    const jap = await maakPlan(a, { soort: "jap", beginjaar: String(new Date().getFullYear()), titel: "JAP" });
    const d = (await haalAudit(a, auditId))!;
    await expect(neemAuditActiesOpInPlan(await ctx(auditor), jap.id, d.alleActies.map((x) => x.id))).rejects.toBeInstanceOf(GeenToegang);
    const lopend = d.alleActies.filter((x) => x.status !== "geschrapt").map((x) => x.id);
    expect(await neemAuditActiesOpInPlan(a, jap.id, lopend)).toBe(lopend.length);
    const p = (await haalPlan(a, jap.id))!;
    expect(p.acties.length).toBe(lopend.length);
  });

  it("ontkoppelen kan niet in een afgesloten audit", async () => {
    const d = (await haalAudit(await ctx(admin), auditId))!;
    const k = Object.values(d.vragen.find((v) => v.acties.length > 0)!.actieKoppelingen)[0];
    await expect(ontkoppelVanEis(await ctx(admin), k)).rejects.toThrow(/afgesloten audit/);
  });

  it("centrale checklijst: enkel KIS-beheerder, nieuwe versie geldt voor het concept", async () => {
    await expect(lijstChecklijstVersies(admin.id)).rejects.toBeInstanceOf(GeenToegang);
    const v = await nieuweChecklijstVersie(beheerder.id);
    expect(v.versie).toBe(2);
    const h = (await haalChecklijstVersie(beheerder.id, v.id))!;
    expect(h.eisen.length).toBe(104);
    await voegChecklijstEisToe(beheerder.id, v.id, { code: "C-III-99", boek: "III", categorie: "Nieuw", eis: "Nieuwe testeis" });
    await verwijderChecklijstEis(beheerder.id, h.eisen.find((e) => e.code === "C-VII-02")!.id);
    // Bedrijf A heeft een geopende audit en nog geen concept; bedrijf B start na publicatie.
    await publiceerChecklijstVersie(beheerder.id, v.id);
    await expect(voegChecklijstEisToe(beheerder.id, v.id, { code: "C-X-99", boek: "X", categorie: "x", eis: "y" })).rejects.toThrow(/conceptversie/);
    const rb = await startAudit(await ctx(adminB, B), "compliance");
    const db = (await haalAudit(await ctx(adminB, B), rb.id))!;
    expect(db.checklijst?.versie).toBe(2);
    expect(db.vragen.some((x) => x.sleutel === "C-III-99")).toBe(true);
    expect(db.vragen.some((x) => x.sleutel === "C-VII-02")).toBe(false);
    // De geopende audit van A blijft op versie 1.
    const open = (await lijstAudits(await ctx(admin))).find((x) => x.status === "geopend")!;
    expect((await haalAudit(await ctx(admin), open.id))!.checklijst?.versie).toBe(1);
  });

  it("keuzelijsten voor een actie: ook met bewerkrecht op de audit zonder toegang tot GPP en JAP", async () => {
    const a = await ctx(admin);
    await zetModuleNiveaus(a, auditor.id, { audit: "bewerken", "gpp-jap": "geen", logboek: "bewerken", bibliotheek: "zien" });
    const k = await actieKeuzes(await ctx(auditor));
    expect(Array.isArray(k.personen)).toBe(true);
    await expect(actieKeuzes(await ctx(kijker))).resolves.toBeTruthy(); // kijker heeft standaard "zien" op GPP en JAP
    await zetModuleNiveaus(a, kijker.id, { "gpp-jap": "geen" });
    await expect(actieKeuzes(await ctx(kijker))).rejects.toBeInstanceOf(GeenToegang);
  });
});
