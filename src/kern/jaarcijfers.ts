/**
 * Jaarcijfers van het logboek per bedrijf (definities: jaarcijfers-regels.ts).
 * Enkel voor verwerkers. Telt ook vertrouwelijke items mee (enkel aantallen,
 * geen inhoud).
 */
import { sql } from "drizzle-orm";
import { metBedrijf } from "@/db";
import { berekenJaarcijfers, type JaarGebeurtenis, type Jaarcijfers } from "./jaarcijfers-regels";
import { archiveerInactieveItems } from "./logboek-verwerking";
import { vereisRecht, type BedrijfsContext } from "./toegang";

export { berekenJaarcijfers, type Jaarcijfers } from "./jaarcijfers-regels";

const RELEVANT = ["aangemaakt", "status_gewijzigd", "gearchiveerd", "hersteld", "verwijderd", "verwijdering_ongedaan"];

/** Huidig jaar in Belgische tijd. */
export function huidigJaar(nu = new Date()): number {
  return Number(nu.toLocaleString("en-GB", { timeZone: "Europe/Brussels", year: "numeric" }));
}

export async function jaarcijfersLogboek(ctx: BedrijfsContext, jaar: number): Promise<{ cijfers: Jaarcijfers; jaren: number[] }> {
  vereisRecht(ctx, "logboek.verwerken");
  // Eerst eventuele achterstallige automatische archivering, zodat de cijfers volledig zijn.
  await archiveerInactieveItems(ctx);
  return metBedrijf(ctx.gebruiker.id, ctx.bedrijf.id, async (tx) => {
    const rijen = await tx.execute<{ id: string; soort: string; jaar: number; status_na: string; automatisch: boolean | null }>(sql`
      select logboekitem_id::text as id, soort, status_na,
             extract(year from tijdstip at time zone 'Europe/Brussels')::int as jaar,
             (gegevens ->> 'automatisch')::boolean as automatisch
      from logboek_gebeurtenis
      where bedrijf_id = ${ctx.bedrijf.id}::uuid
        and soort in (${sql.join(RELEVANT.map((s) => sql`${s}`), sql`, `)})
        and tijdstip < make_timestamptz(${jaar + 1}, 1, 1, 0, 0, 0, 'Europe/Brussels')
      order by tijdstip, logboek_gebeurtenis.id`);
    const gebeurtenissen: JaarGebeurtenis[] = rijen.map((r) => ({
      logboekitemId: r.id, soort: r.soort, jaar: Number(r.jaar), statusNa: r.status_na, automatisch: !!r.automatisch,
    }));
    const jarenRij = await tx.execute<{ jaar: number }>(sql`
      select distinct extract(year from tijdstip at time zone 'Europe/Brussels')::int as jaar
      from logboek_gebeurtenis where bedrijf_id = ${ctx.bedrijf.id}::uuid order by 1 desc`);
    const jaren = new Set(jarenRij.map((r) => Number(r.jaar)));
    jaren.add(huidigJaar());
    return { cijfers: berekenJaarcijfers(gebeurtenissen, jaar), jaren: [...jaren].sort((a, b) => b - a) };
  });
}
