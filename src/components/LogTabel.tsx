import { beschrijf, toonWaarde, veldnaam, type LogContext, type LogRij } from "@/kern/activiteitenlog";

/** Velden die enkel technisch zijn en in de details niets bijbrengen. */
const VERBORGEN = new Set(["id", "bedrijf_id"]);

const tijd = (d: Date) => d.toLocaleString("nl-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "medium" });

export function LogTabel({ rijen, context }: { rijen: LogRij[]; context: LogContext }) {
  if (rijen.length === 0) return <p className="melding">Nog geen activiteiten.</p>;
  return (
    <table className="tabel">
      <thead><tr><th>Wanneer</th><th>Door</th><th>Wat</th><th>Details</th></tr></thead>
      <tbody>
        {rijen.map((r) => {
          const velden = Object.entries(r.wijzigingen).filter(([k]) => !VERBORGEN.has(k));
          return (
            <tr key={r.id}>
              <td>{tijd(r.tijdstip)}</td>
              <td>{r.gebruikerId ? context.namen.get(r.gebruikerId) ?? "Onbekend account" : "Systeem"}</td>
              <td>{beschrijf(r, context)}</td>
              <td>
                {velden.length > 0 && (
                  <details>
                    <summary>{velden.length} veld{velden.length === 1 ? "" : "en"}</summary>
                    <ul className="logdetails">
                      {velden.map(([k, v]) => (
                        <li key={k}>
                          <strong>{veldnaam(k)}</strong>:{" "}
                          {r.handeling === "toegevoegd" ? toonWaarde(k, v.nieuw, context)
                            : `${toonWaarde(k, v.oud, context)} → ${toonWaarde(k, v.nieuw, context)}`}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
