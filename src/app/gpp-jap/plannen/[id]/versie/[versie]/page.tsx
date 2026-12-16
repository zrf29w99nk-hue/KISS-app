import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { haalVaststelling } from "@/kern/plannen";
import { functieNaam, ACTIE_STATUS_NAMEN, PLAN_SOORT_NAMEN, PRIORITEIT_NAMEN, type ActieStatus, type PlanSoort, type Prioriteit } from "@/kern/actie-regels";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { datum } from "@/components/Acties";

/** Vaste momentopname van een vastgesteld plan: verandert nooit meer. */
export default async function Vaststelling({ params }: { params: Promise<{ id: string; versie: string }> }) {
  const { id, versie } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "acties.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot GPP en JAP." />;
  const v = await haalVaststelling(ctx, id, Number(versie));
  if (!v) notFound();
  const m = v.momentopname;
  return (
    <>
      <p className="geen-print"><Link href={`/gpp-jap/plannen/${id}`}>← Huidige stand van het plan</Link></p>
      <h1>{v.naam}{m.plan.titel !== v.naam && <> · {m.plan.titel}</>} · versie {v.versie}</h1>
      <p>{PLAN_SOORT_NAMEN[m.plan.soort as PlanSoort]} van {ctx.bedrijf.naam}, vastgesteld op <strong>{datum(v.vastgesteldOp)}</strong>
        {v.vermelding && <> ({v.vermelding})</>}.</p>
      <p className="uitleg">Vaste momentopname zoals het plan op dat moment was (geregistreerd {tijd(v.geregistreerdOp)} door {v.door}).
        Ze verandert niet meer; de actuele stand van de acties zie je op het plan zelf.</p>
      {m.plan.inleiding && (<><h2>Inleiding</h2><p className="vrije-tekst">{m.plan.inleiding}</p></>)}
      <h2>Acties ({m.acties.length})</h2>
      <table className="tabel">
        <thead><tr><th>Nummer</th><th>Actie</th><th>Verantwoordelijke</th><th>Deadline</th><th>Prioriteit</th><th>Domein</th><th>Status toen</th><th>Voortgang toen</th></tr></thead>
        <tbody>
          {m.acties.map((a) => (
            <tr key={a.id}>
              <td className="nowrap">{a.nummer}</td>
              <td>{a.titel}</td>
              <td>{a.verantwoordelijke ?? functieNaam(a.verantwoordelijke_functie) ?? "—"}</td>
              <td>{datum(a.deadline) || (a.gepland_jaar ? `in ${a.gepland_jaar}` : "—")}</td>
              <td>{a.prioriteit ? PRIORITEIT_NAMEN[a.prioriteit as Prioriteit] : "—"}</td>
              <td>{a.domein ?? "—"}</td>
              <td>{ACTIE_STATUS_NAMEN[a.status as ActieStatus] ?? a.status}</td>
              <td>{a.voortgang} %</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
