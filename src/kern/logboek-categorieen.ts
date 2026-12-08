/**
 * Logboekcategorieën per bedrijf (stap 5).
 *
 * - Elk bedrijf start met de standaardlijst (de databank zet die klaar).
 * - Beheer: wie "logboek.categorieen" heeft: enkel bedrijfsadmin en
 *   gemachtigde consultant (BESLIST door Rob, 2026-12-08). Toevoegen, hernoemen, volgorde wijzigen,
 *   uit- en inschakelen. Nooit verwijderen.
 * - Uitgeschakeld: niet meer te kiezen bij nieuwe invoer of bij een wijziging,
 *   maar bestaande items behouden hun categorie (en blijven filterbaar).
 * - De code ligt vast en staat in het item; hernoemen verandert enkel de
 *   weergave, ook bij oudere items (het activiteitenlog bewaart de oude naam).
 */
import { and, asc, eq } from "drizzle-orm";
import { metBedrijf } from "@/db";
import { logboekCategorie } from "@/db/schema";
import { KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import { categorieCode, MAX_CATEGORIEEN } from "./profiel-regels";
import type { Categorie } from "./logboek-regels";

export interface CategorieDetail extends Categorie { standaard: boolean; volgorde: number }

/** Volledige lijst van het actieve bedrijf (ook uitgeschakelde), in de ingestelde volgorde. */
export async function categorieenVan(ctx: BedrijfsContext): Promise<CategorieDetail[]> {
  vereisRecht(ctx, "logboek.invoeren");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({
      code: logboekCategorie.code, naam: logboekCategorie.naam, actief: logboekCategorie.actief,
      standaard: logboekCategorie.standaard, volgorde: logboekCategorie.volgorde,
    })
      .from(logboekCategorie)
      .where(eq(logboekCategorie.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(logboekCategorie.volgorde), asc(logboekCategorie.naam)));
}

function controleerNaam(naam: string): string {
  const n = (naam ?? "").replace(/\s+/g, " ").trim();
  if (!n) throw new KisFout("Geef een naam voor de categorie.");
  if (n.length > 40) throw new KisFout("De naam is te lang (maximaal 40 tekens).");
  return n;
}

function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (t.includes("logboek_categorie_naam_uniek")) throw new KisFout("Er bestaat al een categorie met deze naam (eventueel uitgeschakeld).");
  throw e;
}

export async function voegCategorieToe(ctx: BedrijfsContext, naam: string): Promise<string> {
  vereisRecht(ctx, "logboek.categorieen");
  const n = controleerNaam(naam);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const lijst = await tx.select().from(logboekCategorie).where(eq(logboekCategorie.bedrijfId, ctx.bedrijf.id)).for("update");
    if (lijst.filter((c) => c.actief).length >= MAX_CATEGORIEEN) {
      throw new KisFout(`Maximaal ${MAX_CATEGORIEEN} actieve categorieën. Schakel er eerst een uit.`);
    }
    const code = categorieCode(n, lijst.map((c) => c.code));
    const volgorde = Math.max(0, ...lijst.map((c) => c.volgorde)) + 10;
    await tx.insert(logboekCategorie).values({
      bedrijfId: ctx.bedrijf.id, code, naam: n, volgorde, aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    });
    return code;
  }).catch(vertaal);
}

async function wijzig(ctx: BedrijfsContext, code: string, waarden: Partial<{ naam: string; actief: boolean; volgorde: number }>) {
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(logboekCategorie)
      .set({ ...waarden, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(logboekCategorie.bedrijfId, ctx.bedrijf.id), eq(logboekCategorie.code, code)))
      .returning({ code: logboekCategorie.code });
    if (r.length === 0) throw new KisFout("Onbekende categorie.");
  }).catch(vertaal);
}

export async function hernoemCategorie(ctx: BedrijfsContext, code: string, naam: string) {
  vereisRecht(ctx, "logboek.categorieen");
  await wijzig(ctx, code, { naam: controleerNaam(naam) });
}

export async function zetCategorieActief(ctx: BedrijfsContext, code: string, actief: boolean) {
  vereisRecht(ctx, "logboek.categorieen");
  if (actief) {
    const lijst = await categorieenVan(ctx);
    if (lijst.filter((c) => c.actief).length >= MAX_CATEGORIEEN) {
      throw new KisFout(`Maximaal ${MAX_CATEGORIEEN} actieve categorieën. Schakel er eerst een uit.`);
    }
  }
  await wijzig(ctx, code, { actief });
}

/** Eén plaats hoger of lager in de lijst. */
export async function verplaatsCategorie(ctx: BedrijfsContext, code: string, richting: "op" | "neer") {
  vereisRecht(ctx, "logboek.categorieen");
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const lijst = await tx.select().from(logboekCategorie).where(eq(logboekCategorie.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(logboekCategorie.volgorde), asc(logboekCategorie.naam)).for("update");
    const i = lijst.findIndex((c) => c.code === code);
    if (i < 0) throw new KisFout("Onbekende categorie.");
    const j = richting === "op" ? i - 1 : i + 1;
    if (j < 0 || j >= lijst.length) return;
    [lijst[i], lijst[j]] = [lijst[j], lijst[i]];
    // Volgorde opnieuw nummeren (10, 20, ...) en enkel gewijzigde rijen bijwerken.
    for (const [k, c] of lijst.entries()) {
      const nieuw = (k + 1) * 10;
      if (c.volgorde === nieuw) continue;
      await tx.update(logboekCategorie).set({ volgorde: nieuw, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
        .where(and(eq(logboekCategorie.bedrijfId, ctx.bedrijf.id), eq(logboekCategorie.code, c.code)));
    }
  });
}
