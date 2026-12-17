import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { actieKeuzes } from "@/kern/acties";
import { auditKeuzes, haalAudit } from "@/kern/audit";
import { HERKOMST_NAMEN, MAX_VASTSTELLING, boekNaam } from "@/kern/audit-regels";
import {
  actieUitEisActie, beoordeelActie, bevestigVorigeActie, koppelActieAanEisActie, koppelDocumentAanEisActie, koppelLogboekAanEisActie,
  ontkoppelEisActie, verwijderVrijeVaststellingActie,
} from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { ActieStatusLabel, ActieVelden, Deadline, Voortgang } from "@/components/Acties";
import { AuditStatusLabel, AuditTabs, ResultaatKeuze, ResultaatLabel } from "@/components/Audit";

/** Eén eis van een audit: beoordeling, actie maken of koppelen, bewijs (document, logboek). */
export default async function EisPagina({ params }: { params: Promise<{ id: string; vraagId: string }> }) {
  const { id, vraagId } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "audit.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de interne audit." />;
  const a = await haalAudit(ctx, id);
  if (!a) notFound();
  const i = a.vragen.findIndex((x) => x.id === vraagId);
  if (i < 0) notFound();
  const v = a.vragen[i];
  const vorige = a.vragen[i - 1];
  const volgende = a.vragen[i + 1];
  const [keuzes, ak] = await Promise.all([
    a.magVoorbereiden ? auditKeuzes(ctx) : null,
    a.magBeoordelen ? actieKeuzes(ctx) : null,
  ]);
  const b = ctx.bedrijf.id;
  const verborgen = <><input type="hidden" name="bedrijfId" value={b} /><input type="hidden" name="auditId" value={a.id} /><input type="hidden" name="vraagId" value={v.id} /></>;
  const kanOntkoppelen = a.magVoorbereiden;
  const koppelbaar = keuzes?.lopendeActies.filter((x) => !v.acties.some((y) => y.id === x.id)) ?? [];
  const docs = keuzes?.documenten.filter((d) => !v.documenten.some((y) => y.id === d.id)) ?? [];

  return (
    <>
      <AuditTabs actief="compliance" />
      <p className="geen-print">
        <Link href={`/audit/${a.id}#eis-${v.id}`}>← {a.nummer}</Link>
        {vorige && <> · <Link href={`/audit/${a.id}/eis/${vorige.id}`}>vorige eis</Link></>}
        {volgende && <> · <Link href={`/audit/${a.id}/eis/${volgende.id}`}>volgende eis</Link></>}
      </p>
      <h1>{v.label}</h1>
      <p>{boekNaam(v.boek)} · {HERKOMST_NAMEN[v.herkomst]} · {a.nummer} <AuditStatusLabel status={a.status} />
        {v.vervallen && <> · <span className="badge">Vervallen</span></>}{v.nieuw && <> · <span className="badge status-nieuw">Nieuw sinds de vorige audit</span></>}</p>

      <h2>Eis</h2>
      <p className="vrije-tekst">{v.eis}</p>
      {(v.actieTitel || v.actieToelichting) && (
        <>
          <h2>Actievoorstel</h2>
          {v.actieTitel && <p><strong>{v.actieTitel}</strong></p>}
          {v.actieToelichting && <p className="vrije-tekst">{v.actieToelichting}</p>}
        </>
      )}

      <h2>Beoordeling</h2>
      <p><ResultaatLabel resultaat={v.resultaat} />{v.beoordeeldOp && <span className="uitleg"> · {tijd(v.beoordeeldOp)}{v.beoordeeldDoorNaam && ` door ${v.beoordeeldDoorNaam}`}</span>}</p>
      {v.vaststelling && <p className="vrije-tekst">{v.vaststelling}</p>}
      {(v.vorigResultaat || v.vorigeActies.length > 0) && (
        <div className="vak">
          <p><strong>Vorige audit:</strong> {v.vorigResultaat ? <ResultaatLabel resultaat={v.vorigResultaat} /> : "niet beoordeeld"}</p>
          {v.vorigeVaststelling && <p className="vrije-tekst">{v.vorigeVaststelling}</p>}
          {v.vorigeActies.length > 0 && (
            <>
              <p>Acties van toen, met hun stand van vandaag:</p>
              <ul>{v.vorigeActies.map((x) => (
                <li key={x.id}>{a.magActiesOpenen ? <Link href={`/gpp-jap/acties/${x.id}`}>{x.nummer}</Link> : x.nummer} · {x.titel} <ActieStatusLabel status={x.status} /> <Voortgang waarde={x.voortgang} status={x.status} /></li>
              ))}</ul>
            </>
          )}
        </div>
      )}
      {a.magBeoordelen && !v.vervallen && (
        <section className="vak vak-invoer geen-print">
          <ActieFormulier actie={beoordeelActie} knop="Beoordeling bewaren" behoudInvoer>
            {verborgen}
            <ResultaatKeuze waarde={v.resultaat} />
            <label>Vaststelling<textarea name="vaststelling" rows={3} maxLength={MAX_VASTSTELLING} defaultValue={v.vaststelling ?? ""} /></label>
          </ActieFormulier>
          {!v.resultaat && v.vorigResultaat && (
            <ActieFormulier actie={bevestigVorigeActie} knop="Vorig resultaat bevestigen" className="formulier-rij">{verborgen}</ActieFormulier>
          )}
        </section>
      )}
      {a.status === "concept" && <p className="uitleg">Beoordelen kan nadat de audit geopend is.</p>}

      <h2>Acties ({v.acties.length})</h2>
      {v.acties.length === 0 ? <p className="uitleg">{v.resultaat === "nok" ? "Deze NOK heeft nog geen actie: afsluiten kan pas als er een actie is." : "Nog geen acties."}</p> : (
        <table className="tabel">
          <thead><tr><th>Nummer</th><th>Actie</th><th>Verantwoordelijke</th><th>Deadline of jaar</th><th>Status</th><th>Voortgang</th>{kanOntkoppelen && <th></th>}</tr></thead>
          <tbody>
            {v.acties.map((x) => (
              <tr key={x.id}>
                <td className="nowrap">{a.magActiesOpenen ? <Link href={`/gpp-jap/acties/${x.id}`}>{x.nummer}</Link> : x.nummer}</td>
                <td>{x.titel}</td><td>{x.verantwoordelijke ?? "—"}</td><td><Deadline a={x} /></td>
                <td><ActieStatusLabel status={x.status} /></td><td><Voortgang waarde={x.voortgang} status={x.status} /></td>
                {kanOntkoppelen && <td>
                  <ActieFormulier actie={ontkoppelEisActie} knop="Loskoppelen" className="formulier-rij">
                    {verborgen}<input type="hidden" name="koppelingId" value={v.actieKoppelingen[x.id]} />
                  </ActieFormulier>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {a.magBeoordelen && ak && !v.vervallen && (
        <>
          <details className="vak vak-invoer geen-print" open={v.resultaat === "nok" && v.acties.length === 0}>
            <summary>Nieuwe actie voor deze eis</summary>
            <p className="uitleg">Vooraf ingevuld met het actievoorstel; pas aan waar nodig. De actie krijgt een vaste vermelding van deze audit en eis.
              {!a.magPlannen && " In een GPP of JAP opnemen doet iemand met bewerkrecht op Acties, GPP en JAP."}</p>
            <ActieFormulier actie={actieUitEisActie} knop="Actie aanmaken">
              {verborgen}
              <ActieVelden keuzes={ak} metPlannen={a.magPlannen} waarde={{
                titel: v.actieTitel ?? v.categorie, omschrijving: v.actieToelichting, deadline: null, prioriteit: null, eenheidId: null, domein: null,
                middelen: null, codexBoek: v.boek,
              }} />
            </ActieFormulier>
          </details>
          {koppelbaar.length > 0 && (
            <details className="vak geen-print">
              <summary>Bestaande actie koppelen</summary>
              <p className="uitleg">Bv. een lopende actie uit de vorige audit of uit het logboek die deze eis al behandelt.</p>
              <ActieFormulier actie={koppelActieAanEisActie} knop="Koppelen" className="formulier-rij">
                {verborgen}
                <select name="actie" aria-label="Actie">{koppelbaar.map((x) => <option key={x.id} value={x.id}>{x.nummer} · {x.titel}</option>)}</select>
              </ActieFormulier>
            </details>
          )}
        </>
      )}

      <h2>Bewijs en info</h2>
      {v.documenten.length + v.logboek.length === 0 ? <p className="uitleg">Nog niets gekoppeld.</p> : (
        <ul>
          {v.documenten.map((d) => (
            <li key={d.koppelingId}>Document {d.zichtbaar ? <Link href={`/bibliotheek/${d.id}`}>{d.nummer}</Link> : d.nummer} · {d.titel}
              {kanOntkoppelen && <ActieFormulier actie={ontkoppelEisActie} knop="Loskoppelen" className="formulier-rij">{verborgen}<input type="hidden" name="koppelingId" value={d.koppelingId} /></ActieFormulier>}
            </li>
          ))}
          {v.logboek.map((l) => (
            <li key={l.koppelingId}>Logboek {l.zichtbaar ? <Link href={`/logboek/${l.id}`}>{l.nummer}</Link> : l.nummer} · {l.titel}
              {kanOntkoppelen && <ActieFormulier actie={ontkoppelEisActie} knop="Loskoppelen" className="formulier-rij">{verborgen}<input type="hidden" name="koppelingId" value={l.koppelingId} /></ActieFormulier>}
            </li>
          ))}
        </ul>
      )}
      {a.magVoorbereiden && a.magDocumenten && docs.length > 0 && (
        <ActieFormulier actie={koppelDocumentAanEisActie} knop="Document koppelen" className="formulier-rij geen-print">
          {verborgen}
          <select name="documentId" aria-label="Document uit de bibliotheek">{docs.map((d) => <option key={d.id} value={d.id}>{d.nummer} · {d.titel}</option>)}</select>
        </ActieFormulier>
      )}
      {a.magVoorbereiden && a.magLogboek && (
        <ActieFormulier actie={koppelLogboekAanEisActie} knop="Logboekitem koppelen" className="formulier-rij geen-print">
          {verborgen}
          <input name="nummer" placeholder="LB-2026-0001" aria-label="Logboeknummer" required />
        </ActieFormulier>
      )}

      {a.magBeoordelen && v.herkomst === "vrij" && v.acties.length + v.documenten.length + v.logboek.length === 0 && !v.vorigeVraagId && (
        <details className="verwijderen geen-print">
          <summary>Deze vaststelling verwijderen</summary>
          <ActieFormulier actie={verwijderVrijeVaststellingActie} knop="Verwijderen" gevaar>{verborgen}</ActieFormulier>
        </details>
      )}
    </>
  );
}
