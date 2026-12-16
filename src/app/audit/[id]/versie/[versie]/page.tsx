import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { haalAfsluiting } from "@/kern/audit";
import { HERKOMST_NAMEN, telPerBoek } from "@/kern/audit-regels";
import { ACTIE_STATUS_NAMEN, type ActieStatus } from "@/kern/actie-regels";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { datum } from "@/components/Acties";
import { ResultaatLabel, TellingTabel } from "@/components/Audit";

interface MomentActie { id: string; nummer: string; titel: string; status: string; voortgang: number; verantwoordelijke: string | null; deadline: string | null; gepland_jaar: number | null }
interface MomentVraag {
  id: string; herkomst: string; boek: string; verwijzing: string | null; categorie: string; eis: string; resultaat: string | null;
  vaststelling: string | null; vervallen: boolean; nieuw: boolean; vorig_resultaat: string | null;
  acties: MomentActie[]; documenten: { id: string; nummer: string; titel: string }[];
}
interface Moment {
  nummer: string; titel: string; auditoren: string | null; omvang: string | null; gpp: string | null; jap: string | null;
  checklijst: { versie: number; titel: string } | null; vragen: MomentVraag[];
}

/** Vaste versie van een afgesloten audit: verandert nooit meer. */
export default async function AuditVersie({ params }: { params: Promise<{ id: string; versie: string }> }) {
  const { id, versie } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "audit.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de interne audit." />;
  const f = await haalAfsluiting(ctx, id, Number(versie));
  if (!f) notFound();
  const m = f.momentopname as Moment;
  const vragen = m.vragen.filter((v) => !v.vervallen);
  const telling = telPerBoek(vragen);
  return (
    <>
      <p className="geen-print"><Link href={`/audit/${id}`}>← Huidige stand van de audit</Link></p>
      <h1>{m.nummer} · {m.titel} · versie {f.versie}</h1>
      <p>Afgesloten op <strong>{datum(f.afgeslotenOp)}</strong>{f.vermelding && <> ({f.vermelding})</>}
        {m.checklijst && <> · checklijst versie {m.checklijst.versie}</>}</p>
      <p className="uitleg">Vaste momentopname zoals de audit op dat moment was (geregistreerd {tijd(f.geregistreerdOp)} door {f.door}).
        Ze verandert niet meer; de actuele stand van de acties zie je op de audit zelf.</p>
      <table className="tabel kenmerken"><tbody>
        <tr><th>Auditoren</th><td className="vrije-tekst">{m.auditoren ?? "—"}</td></tr>
        <tr><th>Omvang</th><td className="vrije-tekst">{m.omvang ?? "—"}</td></tr>
        <tr><th>GPP / JAP</th><td>{[m.gpp, m.jap].filter(Boolean).join(" · ") || "—"}</td></tr>
      </tbody></table>
      <h2>Resultaat</h2>
      <TellingTabel boeken={telling.boeken} totaal={telling.totaal} />
      <h2>Eisen</h2>
      <table className="tabel">
        <thead><tr><th>Resultaat</th><th>Eis</th><th>Vaststelling</th><th>Acties toen</th></tr></thead>
        <tbody>
          {vragen.map((v) => (
            <tr key={v.id}>
              <td><ResultaatLabel resultaat={v.resultaat} /></td>
              <td><strong>{v.verwijzing ? `${v.verwijzing} · ` : ""}{v.categorie}</strong>{v.herkomst !== "checklijst" && <> <span className="badge">{HERKOMST_NAMEN[v.herkomst]}</span></>}
                <br />{v.eis}</td>
              <td className="vrije-tekst">{v.vaststelling}{v.documenten.length > 0 && <><br /><span className="uitleg">Bewijs: {v.documenten.map((d) => `${d.nummer} ${d.titel}`).join(", ")}</span></>}</td>
              <td>{v.acties.map((x) => <div key={x.id}>{x.nummer} · {x.titel} ({ACTIE_STATUS_NAMEN[x.status as ActieStatus] ?? x.status}, {x.voortgang} %)</div>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
