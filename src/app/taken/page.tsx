import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { mijnTaken } from "@/kern/acties";
import { ActiesTabel, ActiesTabs } from "@/components/Acties";

type Zoek = Record<string, string | string[] | undefined>;

/**
 * Mijn taken (stap 8): de acties waarvoor jij verantwoordelijk bent. Voor
 * iedereen, ook zonder toegang tot de module acties. BESLIST door Rob
 * (14/12/2026). Later komen hier ook taken uit andere hoofdstukken bij.
 */
export default async function MijnTaken({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  const sp = await searchParams;
  const afgerond = sp.weergave === "alle";
  const { gekoppeld, taken } = await mijnTaken(ctx, { afgerond });
  return (
    <>
      <h1>Mijn taken</h1>
      {heeftRecht(ctx, "acties.lezen") && <ActiesTabs actief="taken" />}
      <p className="uitleg">Acties waarvoor jij verantwoordelijk bent in {ctx.bedrijf.naam}. Open een taak om de voortgang bij te houden of ze op Uitgevoerd te zetten.</p>
      {!gekoppeld ? (
        <p className="melding">Je account is nog niet gekoppeld aan een persoon in het bedrijfsprofiel. Vraag een admin om je functie in te vullen
          (Bedrijfsinstellingen, gebruikers) of je persoon aan je account te koppelen. Daarna verschijnen hier de acties waarvoor je verantwoordelijk bent.</p>
      ) : (
        <>
          <p>{afgerond ? <Link href="/taken">Enkel lopende taken tonen</Link> : <Link href="/taken?weergave=alle">Ook uitgevoerde en geschrapte tonen</Link>}</p>
          {taken.length === 0
            ? <p className="melding">{afgerond ? "Je hebt geen taken." : "Je hebt geen lopende taken."}</p>
            : <ActiesTabel acties={taken} metVerantwoordelijke={false} metPlannen={heeftRecht(ctx, "acties.lezen")} />}
        </>
      )}
    </>
  );
}
