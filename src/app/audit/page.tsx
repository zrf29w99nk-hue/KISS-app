import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { lijstAudits, magAuditBeheren } from "@/kern/audit";
import { AUDIT_SOORTEN, auditSoortNaam } from "@/kern/audit-regels";
import { datum } from "@/components/Acties";
import { startAuditActie } from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { AuditStatusLabel, AuditTabs, percentageTekst } from "@/components/Audit";

type Zoek = Record<string, string | string[] | undefined>;

/** Interne audit: submenu's per auditsoort. Compliance audit is de eerste (BESLIST Rob, 16/12/2026). */
export default async function InterneAudit({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "audit"))) return <GeenToegangMelding tekst={`Interne audit zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx, "audit.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de interne audit." />;
  const sp = await searchParams;
  const soortCode = typeof sp.soort === "string" ? sp.soort : "compliance";
  const soort = AUDIT_SOORTEN.find((s) => s.code === soortCode) ?? AUDIT_SOORTEN[0];

  if (!soort.beschikbaar) {
    return (
      <>
        <h1>Interne audit</h1>
        <AuditTabs actief={soort.code as "vca" | "fod"} />
        <p className="melding">{soort.naam} komt in een latere stap. Gebruik voorlopig de compliance audit.</p>
      </>
    );
  }

  const audits = await lijstAudits(ctx, soort.code);
  const lopend = audits.filter((a) => a.status !== "afgesloten");
  const afgesloten = audits.filter((a) => a.status === "afgesloten");
  const beheer = magAuditBeheren(ctx);

  return (
    <>
      <h1>Interne audit</h1>
      <AuditTabs actief="compliance" />
      <p className="uitleg">
        {soort.omschrijving} Een audit start als concept, wordt geopend om te beoordelen (OK, NOK of NVT) en wordt daarna afgesloten.
        Bij het afsluiten bewaart KIS een vaste versie en staat meteen het concept voor de volgende audit klaar, met de vorige resultaten ernaast.
        {heeftRecht(ctx, "audit.instellingen") && <> <Link href="/audit/instellingen">Instellingen (eigen eisen)</Link></>}
      </p>

      <h2>Lopend</h2>
      {lopend.length === 0 ? (
        <>
          <p className="melding">Er loopt geen {auditSoortNaam(soort.code).toLowerCase()}.</p>
          {beheer && audits.length === 0 && (
            <section className="vak vak-invoer">
              <h2>Eerste audit starten</h2>
              <p className="uitleg">KIS maakt een concept met alle eisen van de centrale checklijst en de eigen eisen van {ctx.bedrijf.naam}.
                Je kan het concept eerst voorbereiden (auditoren, omvang, GPP en JAP) en het daarna openen om te beoordelen.</p>
              <ActieFormulier actie={startAuditActie} knop="Concept aanmaken">
                <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
                <input type="hidden" name="soort" value={soort.code} />
                <label>Titel (optioneel)<input name="titel" maxLength={200} placeholder={soort.naam} /></label>
              </ActieFormulier>
            </section>
          )}
        </>
      ) : <AuditLijst audits={lopend} />}

      <h2>Afgesloten</h2>
      {afgesloten.length === 0 ? <p className="uitleg">Nog geen afgesloten audits.</p> : <AuditLijst audits={afgesloten} />}
    </>
  );
}

function AuditLijst({ audits }: { audits: Awaited<ReturnType<typeof lijstAudits>> }) {
  return (
    <table className="tabel">
      <thead><tr><th>Nummer</th><th>Titel</th><th>Status</th><th>Geopend</th><th>Afgesloten</th><th>OK</th><th>NOK</th><th>NVT</th><th>Te beoordelen</th><th>% conform</th></tr></thead>
      <tbody>
        {audits.map((a) => (
          <tr key={a.id}>
            <td className="nowrap"><Link href={`/audit/${a.id}`}>{a.nummer}</Link></td>
            <td>{a.titel}</td>
            <td><AuditStatusLabel status={a.status} />{a.versies > 1 && <span className="uitleg"> · {a.versies} versies</span>}</td>
            <td>{a.geopendOp ? a.geopendOp.toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" }) : "—"}</td>
            <td>{a.afgeslotenOp ? datum(a.afgeslotenOp) : "—"}</td>
            <td>{a.ok}</td><td>{a.nok}</td><td>{a.nvt}</td><td>{a.open}</td>
            <td className="percentage">{percentageTekst(a.percentage)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
