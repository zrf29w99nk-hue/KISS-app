import Link from "next/link";
import {
  DOCUMENT_HOOFDSTUKKEN, DOCUMENT_SOORTEN, DOCUMENT_STATUS_NAMEN, soortNaam, teHerzien, type DocumentStatus,
} from "@/kern/document-regels";
import { vandaag } from "@/kern/profiel-regels";

export interface DocumentRij {
  id: string; nummer: string; titel: string; soort: string; status: DocumentStatus; geldendeVersie: number | null;
  vertrouwelijk: boolean; openConcept: boolean; herzienTegen: string | null; gewijzigdOp: Date;
}

const datum = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" });

/** Tabel met documenten: dezelfde weergave in de bibliotheek en in elk hoofdstuk dat documenten toont. */
export function DocumentenTabel({ documenten }: { documenten: DocumentRij[] }) {
  const d0 = vandaag();
  return (
    <table className="tabel">
      <thead><tr><th>Nummer</th><th>Titel</th><th>Soort</th><th>Status</th><th>Versie</th><th>Te herzien tegen</th></tr></thead>
      <tbody>
        {documenten.map((d) => (
          <tr key={d.id}>
            <td><Link href={`/bibliotheek/${d.id}`}>{d.nummer}</Link></td>
            <td>
              <Link href={`/bibliotheek/${d.id}`}>{d.titel}</Link>
              {d.vertrouwelijk && <> <span className="badge badge-vertrouwelijk">Vertrouwelijk</span></>}
              {d.openConcept && <> <span className="badge">Concept klaar</span></>}
            </td>
            <td>{soortNaam(d.soort)}</td>
            <td><span className={`status status-${d.status}`}>{DOCUMENT_STATUS_NAMEN[d.status]}</span></td>
            <td>{d.geldendeVersie ? `v${d.geldendeVersie}` : <span className="uitleg">geen</span>}</td>
            <td>
              {d.herzienTegen
                ? <>{datum(d.herzienTegen)}{teHerzien(d.herzienTegen, d0) && d.status !== "vervallen" && <> <span className="badge badge-vertrouwelijk">Verstreken</span></>}</>
                : <span className="uitleg">—</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Velden van een document (nieuw of wijzigen). */
export function DocumentVelden({ waarde }: {
  waarde?: { titel: string; omschrijving: string | null; soort: string; hoofdstuk: string; vertrouwelijk: boolean; herzienTegen: string | null };
}) {
  return (
    <>
      <label>Titel <span className="verplicht">(verplicht)</span><input name="titel" required maxLength={200} defaultValue={waarde?.titel ?? ""} /></label>
      <label>Soort
        <select name="soort" defaultValue={waarde?.soort ?? "andere"}>
          {DOCUMENT_SOORTEN.map((s) => <option key={s.code} value={s.code}>{s.naam}</option>)}
        </select>
      </label>
      <label>Ook tonen in
        <select name="hoofdstuk" defaultValue={waarde?.hoofdstuk ?? "bibliotheek"}>
          {DOCUMENT_HOOFDSTUKKEN.map((h) => <option key={h.code} value={h.code}>{h.code === "bibliotheek" ? "Enkel de bibliotheek" : h.naam}</option>)}
        </select>
        <span className="uitleg">Het document blijft één document: elk hoofdstuk toont hetzelfde document met dezelfde versies.</span>
      </label>
      <label>Omschrijving (optioneel)<textarea name="omschrijving" rows={3} maxLength={4000} defaultValue={waarde?.omschrijving ?? ""} /></label>
      <label>Te herzien tegen (optioneel)
        <input type="date" name="herzienTegen" defaultValue={waarde?.herzienTegen ?? ""} />
        <span className="uitleg">Een eigen herinneringsdatum. KIS legt geen wettelijke termijnen op.</span>
      </label>
      <label className="vinkje">
        <input type="checkbox" name="vertrouwelijk" value="ja" defaultChecked={!!waarde?.vertrouwelijk} />
        <span>Vertrouwelijk <span className="uitleg">(enkel zichtbaar voor wie de bibliotheek beheert)</span></span>
      </label>
    </>
  );
}

/** Bestandsveld plus keuze concept of meteen definitief. */
export function VersieVelden({ extensies, maxMb, eerste }: { extensies: string[]; maxMb: number; eerste?: boolean }) {
  return (
    <>
      <label>Bestand <span className="verplicht">(verplicht)</span>
        <input type="file" name="bestand" required accept={extensies.map((e) => `.${e}`).join(",")} />
        <span className="uitleg">Eén bestand tot {maxMb} MB. Pdf, foto&apos;s en Office-bestanden.</span>
      </label>
      {!eerste && <label>Wat is er gewijzigd? (optioneel)<textarea name="wijziging" rows={2} maxLength={2000} /></label>}
      <label className="vinkje">
        <input type="checkbox" name="definitief" value="ja" />
        <span>Meteen definitief maken <span className="uitleg">(anders wordt het een concept; een definitieve versie kan nooit meer wijzigen)</span></span>
      </label>
    </>
  );
}

export function BibliotheekTabs({ actief }: { actief: "documenten" | "sjablonen" }) {
  return (
    <nav className="tabbladen" aria-label="Bibliotheek">
      <Link href="/bibliotheek" aria-current={actief === "documenten" ? "page" : undefined}>Documenten</Link>
      <Link href="/bibliotheek?weergave=sjablonen" aria-current={actief === "sjablonen" ? "page" : undefined}>Blanco sjablonen</Link>
    </nav>
  );
}
