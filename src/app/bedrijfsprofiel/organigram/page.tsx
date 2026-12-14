import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { leesProfiel, magProfielWijzigen, type Toewijzing } from "@/kern/bedrijfsprofiel";
import { bouwOrganigram, PERSOON_ROLLEN, rolNaam } from "@/kern/profiel-regels";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ProfielTabs } from "@/components/Profiel";

type P = Awaited<ReturnType<typeof leesProfiel>>["personen"][number];
type Knoop = { persoon: P; medewerkers: Knoop[] };

function Labels({ id, toewijzingen }: { id: string; toewijzingen: Toewijzing[] }) {
  const rollen = toewijzingen.filter((t) => t.persoonId === id
    && PERSOON_ROLLEN.some((r) => r.code === t.rol && (r.groep === "preventie" || r.groep === "nood")));
  return <>{rollen.map((t) => <span key={t.id} className="badge" style={{ marginLeft: ".3rem" }}>{rolNaam(t.rol, t.omschrijving)}</span>)}</>;
}

function Tak({ k, toewijzingen }: { k: Knoop; toewijzingen: Toewijzing[] }) {
  return (
    <li>
      <Link href={`/bedrijfsprofiel/personen/${k.persoon.id}`}><strong>{k.persoon.voornaam} {k.persoon.achternaam}</strong></Link>
      {k.persoon.functie && <span className="uitleg"> · {k.persoon.functie}</span>}
      <Labels id={k.persoon.id} toewijzingen={toewijzingen} />
      {k.medewerkers.length > 0 && (
        <ul className="organigram">{k.medewerkers.map((m) => <Tak key={m.persoon.id} k={m} toewijzingen={toewijzingen} />)}</ul>
      )}
    </li>
  );
}

/**
 * Organigram: opgebouwd uit de expliciete relatie "rapporteert aan" van elke
 * actieve persoon (BESLIST door Rob, 2026-12-14). Nooit afgeleid uit functietitels.
 */
export default async function Organigram() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const p = await leesProfiel(ctx);
  const actief = p.personen.filter((x) => !x.inactiefOp)
    .sort((a, z) => `${a.achternaam} ${a.voornaam}`.localeCompare(`${z.achternaam} ${z.voornaam}`, "nl"));
  const { bomen, nietIngedeeld } = bouwOrganigram(actief);

  return (
    <>
      <h1>Organigram</h1>
      <ProfielTabs actief="organigram" />
      <p className="uitleg">
        Opgebouwd uit &quot;rapporteert aan&quot; bij elke persoon, met de functie en de preventie- en noodrollen als label.
        {magProfielWijzigen(ctx) ? " Iemand verplaatsen doe je door bij de persoon de leidinggevende te wijzigen." : ""}
        {" "}Druk af met de afdrukfunctie van je browser.
      </p>
      {bomen.length === 0 ? (
        <p className="melding">Nog geen rapporteringslijnen. Vul bij de personen in aan wie ze rapporteren.</p>
      ) : (
        <ul className="organigram organigram-top">{bomen.map((k) => <Tak key={k.persoon.id} k={k} toewijzingen={p.toewijzingen} />)}</ul>
      )}
      {nietIngedeeld.length > 0 && (
        <>
          <h2>Nog niet ingedeeld</h2>
          <p className="uitleg">Personen zonder leidinggevende en zonder medewerkers.</p>
          <ul>
            {nietIngedeeld.map((x) => (
              <li key={x.id}>
                <Link href={`/bedrijfsprofiel/personen/${x.id}`}>{x.voornaam} {x.achternaam}</Link>
                {x.functie && <span className="uitleg"> · {x.functie}</span>}
                <Labels id={x.id} toewijzingen={p.toewijzingen} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
