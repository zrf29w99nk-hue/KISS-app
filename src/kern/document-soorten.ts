/**
 * Documentsoorten per bedrijf (stap 6 nazorg).
 *
 * BESLIST door Rob (2026-12-14): op maat van de klant aan te passen; KIS geeft
 * een basislijst mee (de databank zet die klaar voor elk bedrijf).
 * - Beheer: wie "bibliotheek.instellingen" heeft (VOORSTEL: bedrijfsadmin en
 *   gemachtigde consultant, zoals de logboekcategorieën). Toevoegen,
 *   hernoemen, volgorde wijzigen, uit- en inschakelen. Nooit verwijderen.
 * - Uitgeschakeld: niet meer te kiezen bij een nieuw document of een wijziging;
 *   bestaande documenten behouden hun soort.
 * - "Sjabloon" voedt het tabblad Blanco sjablonen en blijft altijd actief.
 */
import { and, asc, eq } from "drizzle-orm";
import { metBedrijf } from "@/db";
import { documentSoort } from "@/db/schema";
import { KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import { categorieCode } from "./profiel-regels";
import { MAX_SOORTEN, SOORT_SJABLOON, type Soort } from "./document-regels";

export interface SoortDetail extends Soort { standaard: boolean; volgorde: number }

/** Volledige lijst van het actieve bedrijf (ook uitgeschakelde), in de ingestelde volgorde. */
export async function soortenVan(ctx: BedrijfsContext): Promise<SoortDetail[]> {
  vereisRecht(ctx, "bibliotheek.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      code: documentSoort.code, naam: documentSoort.naam, actief: documentSoort.actief,
      standaard: documentSoort.standaard, volgorde: documentSoort.volgorde,
    })
      .from(documentSoort)
      .where(eq(documentSoort.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(documentSoort.volgorde), asc(documentSoort.naam)));
}

function controleerNaam(naam: string): string {
  const n = (naam ?? "").replace(/\s+/g, " ").trim();
  if (!n) throw new KisFout("Geef een naam voor de soort.");
  if (n.length > 60) throw new KisFout("De naam is te lang (maximaal 60 tekens).");
  return n;
}

function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (t.includes("document_soort_naam_uniek")) throw new KisFout("Er bestaat al een soort met deze naam (eventueel uitgeschakeld).");
  if (t.includes("document_soort_sjabloon_actief")) throw new KisFout("De soort voor blanco sjablonen kan niet uitgeschakeld worden.");
  throw e;
}

export async function voegSoortToe(ctx: BedrijfsContext, naam: string): Promise<string> {
  vereisRecht(ctx, "bibliotheek.instellingen");
  const n = controleerNaam(naam);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const lijst = await tx.select().from(documentSoort).where(eq(documentSoort.bedrijfId, ctx.bedrijf.id)).for("update");
    if (lijst.filter((s) => s.actief).length >= MAX_SOORTEN) {
      throw new KisFout(`Maximaal ${MAX_SOORTEN} actieve soorten. Schakel er eerst een uit.`);
    }
    const code = categorieCode(n, lijst.map((s) => s.code));
    const volgorde = Math.max(0, ...lijst.map((s) => s.volgorde)) + 10;
    await tx.insert(documentSoort).values({
      bedrijfId: ctx.bedrijf.id, code, naam: n, volgorde, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    });
    return code;
  }).catch(vertaal);
}

async function wijzig(ctx: BedrijfsContext, code: string, waarden: Partial<{ naam: string; actief: boolean }>) {
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(documentSoort)
      .set({ ...waarden, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(documentSoort.bedrijfId, ctx.bedrijf.id), eq(documentSoort.code, code)))
      .returning({ code: documentSoort.code });
    if (r.length === 0) throw new KisFout("Onbekende soort.");
  }).catch(vertaal);
}

export async function hernoemSoort(ctx: BedrijfsContext, code: string, naam: string) {
  vereisRecht(ctx, "bibliotheek.instellingen");
  await wijzig(ctx, code, { naam: controleerNaam(naam) });
}

export async function zetSoortActief(ctx: BedrijfsContext, code: string, actief: boolean) {
  vereisRecht(ctx, "bibliotheek.instellingen");
  if (!actief && code === SOORT_SJABLOON) throw new KisFout("De soort voor blanco sjablonen kan niet uitgeschakeld worden.");
  if (actief) {
    const lijst = await soortenVan(ctx);
    if (lijst.filter((s) => s.actief).length >= MAX_SOORTEN) {
      throw new KisFout(`Maximaal ${MAX_SOORTEN} actieve soorten. Schakel er eerst een uit.`);
    }
  }
  await wijzig(ctx, code, { actief });
}

/** Eén plaats hoger of lager in de lijst. */
export async function verplaatsSoort(ctx: BedrijfsContext, code: string, richting: "op" | "neer") {
  vereisRecht(ctx, "bibliotheek.instellingen");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const lijst = await tx.select().from(documentSoort).where(eq(documentSoort.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(documentSoort.volgorde), asc(documentSoort.naam)).for("update");
    const i = lijst.findIndex((s) => s.code === code);
    if (i < 0) throw new KisFout("Onbekende soort.");
    const j = richting === "op" ? i - 1 : i + 1;
    if (j < 0 || j >= lijst.length) return;
    [lijst[i], lijst[j]] = [lijst[j], lijst[i]];
    for (const [k, s] of lijst.entries()) {
      const nieuw = (k + 1) * 10;
      if (s.volgorde === nieuw) continue;
      await tx.update(documentSoort).set({ volgorde: nieuw, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
        .where(and(eq(documentSoort.bedrijfId, ctx.bedrijf.id), eq(documentSoort.code, s.code)));
    }
  });
}
