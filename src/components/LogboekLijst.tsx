import Link from "next/link";
import { categorieNaam, logboekNummer, STATUS_NAMEN, type Categorie } from "@/kern/logboek-regels";

export interface LogboekRij {
  id: string; jaar: number; volgnummer: number; titel: string; categorie: string | null; status: string; vertrouwelijk: boolean;
  gearchiveerdOp?: Date | null; verwijderdOp?: Date | null;
  aangemaaktOp: Date; auteur: string; bijlagen: number;
}

export const tijd = (d: Date) => d.toLocaleString("nl-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "short" });

/** Tabel met logboekitems (lijst en beginscherm). */
export function LogboekLijst({ items, categorieen, metAuteur = true }: { items: LogboekRij[]; categorieen: readonly Categorie[]; metAuteur?: boolean }) {
  return (
    <table className="tabel">
      <thead>
        <tr><th>Nummer</th><th>Titel</th><th>Categorie</th><th>Status</th>{metAuteur && <th>Ingevoerd door</th>}<th>Datum</th></tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id}>
            <td className="nowrap">{logboekNummer(i)}</td>
            <td>
              <Link href={`/logboek/${i.id}`}>{i.titel}</Link>
              {i.vertrouwelijk && <> <span className="badge badge-vertrouwelijk">Vertrouwelijk</span></>}
              {i.gearchiveerdOp && <> <span className="badge badge-archief">Gearchiveerd</span></>}
              {i.verwijderdOp && <> <span className="badge badge-verwijderd">Verwijderd</span></>}
              {i.bijlagen > 0 && <span className="uitleg"> · {i.bijlagen} bijlage{i.bijlagen > 1 ? "n" : ""}</span>}
            </td>
            <td>{categorieNaam(i.categorie, categorieen)}</td>
            <td><span className={`status status-${i.status}`}>{STATUS_NAMEN[i.status] ?? i.status}</span></td>
            {metAuteur && <td>{i.auteur}</td>}
            <td className="nowrap">{tijd(i.aangemaaktOp)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
