import Link from "next/link";
import {
  ACTIE_STATUS_NAMEN, EFFECTIVITEIT_NAMEN, MAX_MIDDELEN, MAX_OMSCHRIJVING, MAX_TITEL, PLAN_STATUS_NAMEN, PRIORITEIT_NAMEN, type ActieStatus, type PlanStatus,
  type Effectiviteit, type Prioriteit,
} from "@/kern/actie-regels";

/** Datum "jjjj-mm-dd" als dd/mm/jjjj. */
export const datum = (d: string | null | undefined) =>
  d ? new Date(d + "T12:00:00Z").toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" }) : "";

export function ActieStatusLabel({ status }: { status: string }) {
  return <span className={`status status-${status}`}>{ACTIE_STATUS_NAMEN[status as ActieStatus] ?? status}</span>;
}

export function Voortgang({ waarde }: { waarde: number }) {
  return <span className="nowrap"><span className="voortgang" aria-hidden><span style={{ width: `${waarde}%` }} /></span>{waarde} %</span>;
}

export function PlanStatusLabel({ status }: { status: PlanStatus }) {
  const klasse = status === "concept" ? "concept" : status;
  return <span className={`status status-${klasse}`}>{PLAN_STATUS_NAMEN[status]}</span>;
}

export interface ActieLijstRij {
  id: string; nummer: string; titel: string; status: string; voortgang: number; deadline: string | null; eersteDeadline: string | null;
  prioriteit: string | null; verantwoordelijke: string | null; plannen: string | null; onvolledig: boolean; verstreken: boolean;
  achterstallig?: boolean; domein?: string | null; eenheid?: string | null; effectiviteit?: Effectiviteit | null;
}

/**
 * Deadline met markering. Achterstallig = nog lopend en de oorspronkelijke
 * (of huidige) deadline is verstreken. Het i-tekentje toont de oorspronkelijke
 * deadline, ook nadat de deadline verschoven of de actie overgenomen werd.
 */
export function Deadline({ a }: { a: Pick<ActieLijstRij, "deadline" | "eersteDeadline" | "verstreken" | "achterstallig"> }) {
  const verschoven = !!a.eersteDeadline && a.eersteDeadline !== a.deadline;
  const markeer = a.achterstallig ?? a.verstreken;
  if (!a.deadline && !verschoven) return <span className="uitleg">—</span>;
  return (
    <span className="nowrap">
      {a.deadline ? datum(a.deadline) : <span className="uitleg">—</span>}
      {markeer && <> <span className="badge badge-verstreken">Achterstallig</span></>}
      {(verschoven || markeer) && a.eersteDeadline && (
        <details className="info">
          <summary title="Oorspronkelijke deadline" aria-label="Oorspronkelijke deadline">i</summary>
          <span className="info-tekst">
            Oorspronkelijke deadline: {datum(a.eersteDeadline)}
            {verschoven && a.deadline && <>; nu {datum(a.deadline)}</>}
            {a.verstreken && <> (verstreken)</>}
          </span>
        </details>
      )}
      {(verschoven || markeer) && a.eersteDeadline && <span className="enkel-print uitleg"> (oorspronkelijk {datum(a.eersteDeadline)})</span>}
    </span>
  );
}

/** Tabel met acties: dezelfde weergave in de actielijst, GPP, JAP, Mijn taken en de persoonsfiche. */
export function ActiesTabel({ acties, metPlannen = true, metVerantwoordelijke = true }: {
  acties: ActieLijstRij[]; metPlannen?: boolean; metVerantwoordelijke?: boolean;
}) {
  return (
    <table className="tabel">
      <thead>
        <tr>
          <th>Nummer</th><th>Actie</th>{metVerantwoordelijke && <th>Verantwoordelijke</th>}<th>Deadline</th><th>Prioriteit</th>
          <th>Status</th><th>Voortgang</th>{metPlannen && <th>Plannen</th>}
        </tr>
      </thead>
      <tbody>
        {acties.map((a) => (
          <tr key={a.id}>
            <td className="nowrap"><Link href={`/gpp-jap/acties/${a.id}`}>{a.nummer}</Link></td>
            <td>
              <Link href={`/gpp-jap/acties/${a.id}`}>{a.titel}</Link>
              {a.onvolledig && <> <span className="badge badge-onvolledig">Planning onvolledig</span></>}
            </td>
            {metVerantwoordelijke && <td>{a.verantwoordelijke ?? <span className="uitleg">—</span>}</td>}
            <td><Deadline a={a} /></td>
            <td>{a.prioriteit ? PRIORITEIT_NAMEN[a.prioriteit as Prioriteit] : <span className="uitleg">—</span>}</td>
            <td><ActieStatusLabel status={a.status} />
              {a.effectiviteit && <> <span className={`badge ${a.effectiviteit === "vervolg_nodig" ? "badge-onvolledig" : ""}`}>{EFFECTIVITEIT_NAMEN[a.effectiviteit]}</span></>}</td>
            <td><Voortgang waarde={a.voortgang} /></td>
            {metPlannen && <td>{a.plannen
              ? a.plannen.split(", ").map((n, i) => <span key={n} className="nowrap">{i > 0 && ", "}{n}</span>)
              : <span className="uitleg">Niet ingepland</span>}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface Keuzes {
  personen: { id: string; voornaam: string; achternaam: string; functie: string | null; actief: boolean; heeftAccount: boolean }[];
  eenheden: { id: string; naam: string; soort: string; actief: boolean }[];
  domeinen: { code: string; naam: string; actief: boolean }[];
  plannen: { id: string; naam: string; titel: string }[];
}

export function PersoonKeuze({ personen, waarde, naam = "verantwoordelijkeId", label = "Verantwoordelijke" }: {
  personen: Keuzes["personen"]; waarde?: string | null; naam?: string; label?: string;
}) {
  return (
    <label>{label}
      <select name={naam} defaultValue={waarde ?? ""}>
        <option value="">Nog niet bepaald</option>
        {personen.filter((p) => p.actief || p.id === waarde).map((p) => (
          <option key={p.id} value={p.id}>
            {p.voornaam} {p.achternaam}{p.functie ? ` (${p.functie})` : ""}{p.actief ? "" : " (niet meer actief)"}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Velden van een actie (nieuw of wijzigen). Enkel de titel is verplicht. */
export function ActieVelden({ keuzes, waarde, metPlannen }: {
  keuzes: Keuzes;
  waarde?: { titel: string; omschrijving: string | null; verantwoordelijkeId: string | null; deadline: string | null; prioriteit: string | null;
    eenheidId: string | null; domein: string | null; middelen: string | null };
  /** Bij een nieuwe actie: meteen opnemen in een of meer plannen. */
  metPlannen?: boolean;
}) {
  return (
    <>
      <label>Titel <span className="verplicht">(verplicht)</span>
        <input name="titel" required maxLength={MAX_TITEL} defaultValue={waarde?.titel ?? ""} placeholder="Bv. Trapleuning kelder vastzetten" />
      </label>
      <label>Omschrijving (optioneel)<textarea name="omschrijving" rows={3} maxLength={MAX_OMSCHRIJVING} defaultValue={waarde?.omschrijving ?? ""} /></label>
      <PersoonKeuze personen={keuzes.personen} waarde={waarde?.verantwoordelijkeId} />
      <label>Deadline<input type="date" name="deadline" defaultValue={waarde?.deadline ?? ""} /></label>
      <label>Prioriteit
        <select name="prioriteit" defaultValue={waarde?.prioriteit ?? ""}>
          <option value="">Niet bepaald</option>
          {Object.entries(PRIORITEIT_NAMEN).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
      </label>
      <label>Vestiging of afdeling
        <select name="eenheidId" defaultValue={waarde?.eenheidId ?? ""}>
          <option value="">Hele bedrijf / niet bepaald</option>
          {keuzes.eenheden.filter((e) => e.actief || e.id === waarde?.eenheidId).map((e) => (
            <option key={e.id} value={e.id}>{e.naam} ({e.soort}){e.actief ? "" : " (opgeheven)"}</option>
          ))}
        </select>
      </label>
      <label>Domein
        <select name="domein" defaultValue={waarde?.domein ?? ""}>
          <option value="">Niet bepaald</option>
          {keuzes.domeinen.filter((d) => d.actief || d.code === waarde?.domein).map((d) => (
            <option key={d.code} value={d.code}>{d.naam}{d.actief ? "" : " (uitgeschakeld)"}</option>
          ))}
        </select>
      </label>
      <label>Geraamde middelen (optioneel)
        <input name="middelen" maxLength={MAX_MIDDELEN} defaultValue={waarde?.middelen ?? ""} placeholder="Budget, uren, externe hulp" />
      </label>
      {metPlannen && keuzes.plannen.length > 0 && (
        <fieldset>
          <legend>Meteen opnemen in (optioneel)</legend>
          {keuzes.plannen.map((p) => (
            <label key={p.id} className="vinkje"><input type="checkbox" name="planIds" value={p.id} /> {p.naam}{p.titel !== p.naam ? ` · ${p.titel}` : ""}</label>
          ))}
        </fieldset>
      )}
    </>
  );
}

export function ActiesTabs({ actief }: { actief: "acties" | "plannen" | "taken" | "instellingen" }) {
  return (
    <nav className="tabbladen" aria-label="Acties, GPP en JAP">
      <Link href="/gpp-jap" aria-current={actief === "acties" ? "page" : undefined}>Acties</Link>
      <Link href="/gpp-jap/plannen" aria-current={actief === "plannen" ? "page" : undefined}>GPP en JAP</Link>
      <Link href="/taken" aria-current={actief === "taken" ? "page" : undefined}>Mijn taken</Link>
    </nav>
  );
}
