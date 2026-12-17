import Link from "next/link";
import { RESULTAAT_NAMEN, type Resultaat, type Telling, AUDIT_STATUS_NAMEN, type AuditStatus } from "@/kern/audit-regels";

export function AuditTabs({ actief }: { actief: "compliance" | "vca" | "fod" | "instellingen" }) {
  return (
    <nav className="tabbladen" aria-label="Interne audit">
      <Link href="/audit" aria-current={actief === "compliance" ? "page" : undefined}>Compliance audit</Link>
      <Link href="/audit?soort=vca" aria-current={actief === "vca" ? "page" : undefined}>VCA-audit <span className="badge">Later</span></Link>
      <Link href="/audit?soort=fod" aria-current={actief === "fod" ? "page" : undefined}>FOD compliance <span className="badge">Later</span></Link>
    </nav>
  );
}

export function ResultaatLabel({ resultaat }: { resultaat: string | null }) {
  if (!resultaat) return <span className="resultaat resultaat-open">Te beoordelen</span>;
  return <span className={`resultaat resultaat-${resultaat}`}>{RESULTAAT_NAMEN[resultaat as Resultaat] ?? resultaat}</span>;
}

export function AuditStatusLabel({ status }: { status: string }) {
  const klasse = status === "afgesloten" ? "status-vastgesteld" : status === "geopend" ? "status-in_uitvoering" : "status-concept";
  return <span className={`status ${klasse}`}>{AUDIT_STATUS_NAMEN[status as AuditStatus] ?? status}</span>;
}

export const percentageTekst = (p: number | null) => (p === null ? "—" : `${p}%`);

/** Telling per boek met percentage conform (OK / (OK + NOK)). */
export function TellingTabel({ boeken, totaal }: { boeken: { boek: string; naam: string; telling: Telling }[]; totaal: Telling }) {
  return (
    <table className="tabel cijfers">
      <thead><tr><th>Boek</th><th>Eisen</th><th>OK</th><th>NOK</th><th>NVT</th><th>Te beoordelen</th><th>% conform</th></tr></thead>
      <tbody>
        {boeken.map((b) => (
          <tr key={b.boek}>
            <td><a href={`#boek-${b.boek}`}>{b.naam}</a></td>
            <td className="getal">{b.telling.totaal}</td><td className="getal">{b.telling.ok}</td><td className="getal">{b.telling.nok}</td>
            <td className="getal">{b.telling.nvt}</td><td className="getal">{b.telling.open}</td>
            <td className="getal percentage">{percentageTekst(b.telling.percentage)}</td>
          </tr>
        ))}
        <tr>
          <td><strong>Totaal</strong></td>
          <td className="getal">{totaal.totaal}</td><td className="getal">{totaal.ok}</td><td className="getal">{totaal.nok}</td>
          <td className="getal">{totaal.nvt}</td><td className="getal">{totaal.open}</td>
          <td className="getal percentage">{percentageTekst(totaal.percentage)}</td>
        </tr>
      </tbody>
    </table>
  );
}

export function ResultaatKeuze({ waarde }: { waarde?: string | null }) {
  return (
    <fieldset className="keuze-resultaat">
      <legend className="uitleg">Resultaat</legend>
      <label><input type="radio" name="resultaat" value="ok" defaultChecked={waarde === "ok"} /> OK</label>
      <label><input type="radio" name="resultaat" value="nok" defaultChecked={waarde === "nok"} /> NOK</label>
      <label><input type="radio" name="resultaat" value="nvt" defaultChecked={waarde === "nvt"} /> NVT</label>
    </fieldset>
  );
}
