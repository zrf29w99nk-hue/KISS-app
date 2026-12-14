/**
 * Domeinen van acties per bedrijf (stap 8). Zoals de documentsoorten: KIS
 * geeft een basislijst mee (VOORSTEL, geen wettelijke opsomming), de admin
 * past aan. Toevoegen, hernoemen, uit- en inschakelen; nooit verwijderen.
 * Een uitgeschakeld domein is niet meer te kiezen; bestaande acties behouden het.
 */
import { and, asc, eq } from "drizzle-orm";
import { metBedrijf } from "@/db";
import { actieDomein } from "@/db/schema";
import { KisFout, vereisRecht, type BedrijfsContext } from "./toegang";
import { categorieCode } from "./profiel-regels";

export const MAX_DOMEINEN = 30;

export async function domeinenVan(ctx: BedrijfsContext) {
  vereisRecht(ctx, "acties.lezen");
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, (tx) =>
    tx.select({ code: actieDomein.code, naam: actieDomein.naam, actief: actieDomein.actief, standaard: actieDomein.standaard, volgorde: actieDomein.volgorde })
      .from(actieDomein).where(eq(actieDomein.bedrijfId, ctx.bedrijf.id))
      .orderBy(asc(actieDomein.volgorde), asc(actieDomein.naam)));
}

function controleerNaam(naam: string): string {
  const n = (naam ?? "").replace(/\s+/g, " ").trim();
  if (!n) throw new KisFout("Geef een naam voor het domein.");
  if (n.length > 60) throw new KisFout("De naam is te lang (maximaal 60 tekens).");
  return n;
}

function vertaal(e: unknown): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as { cause?: Error })?.cause?.message) ?? ""}`;
  if (t.includes("actie_domein_naam_uniek")) throw new KisFout("Er bestaat al een domein met deze naam (eventueel uitgeschakeld).");
  throw e;
}

export async function voegDomeinToe(ctx: BedrijfsContext, naam: string): Promise<string> {
  vereisRecht(ctx, "acties.instellingen");
  const n = controleerNaam(naam);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const lijst = await tx.select().from(actieDomein).where(eq(actieDomein.bedrijfId, ctx.bedrijf.id)).for("update");
    if (lijst.filter((d) => d.actief).length >= MAX_DOMEINEN) throw new KisFout(`Maximaal ${MAX_DOMEINEN} actieve domeinen. Schakel er eerst een uit.`);
    const code = categorieCode(n, lijst.map((d) => d.code));
    await tx.insert(actieDomein).values({
      bedrijfId: ctx.bedrijf.id, code, naam: n, volgorde: Math.max(0, ...lijst.map((d) => d.volgorde)) + 10,
      aangemaaktDoor: ctx.gebruiker.id, gewijzigdDoor: ctx.gebruiker.id,
    });
    return code;
  }).catch(vertaal);
}

async function wijzig(ctx: BedrijfsContext, code: string, waarden: Partial<{ naam: string; actief: boolean }>) {
  await metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const r = await tx.update(actieDomein).set({ ...waarden, gewijzigdOp: new Date(), gewijzigdDoor: ctx.gebruiker.id })
      .where(and(eq(actieDomein.bedrijfId, ctx.bedrijf.id), eq(actieDomein.code, code))).returning({ code: actieDomein.code });
    if (r.length === 0) throw new KisFout("Onbekend domein.");
  }).catch(vertaal);
}

export async function hernoemDomein(ctx: BedrijfsContext, code: string, naam: string) {
  vereisRecht(ctx, "acties.instellingen");
  await wijzig(ctx, code, { naam: controleerNaam(naam) });
}

export async function zetDomeinActief(ctx: BedrijfsContext, code: string, actief: boolean) {
  vereisRecht(ctx, "acties.instellingen");
  if (actief && (await domeinenVan(ctx)).filter((d) => d.actief).length >= MAX_DOMEINEN) {
    throw new KisFout(`Maximaal ${MAX_DOMEINEN} actieve domeinen. Schakel er eerst een uit.`);
  }
  await wijzig(ctx, code, { actief });
}
