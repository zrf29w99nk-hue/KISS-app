import Link from "next/link";
import { huidigeGebruiker } from "@/kern/sessie";
import { GeenToegang } from "@/kern/toegang";
import { lijstChecklijstVersies } from "@/kern/checklijst";
import { nieuweChecklijstVersieActie } from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";

/** KIS-beheer: centrale checklijst van de compliance audit, met versies. */
export default async function ChecklijstBeheer() {
  const g = await huidigeGebruiker();
  let versies;
  try {
    versies = await lijstChecklijstVersies(g.id);
  } catch (e) {
    if (e instanceof GeenToegang) return <GeenToegangMelding tekst="Enkel een KIS-beheerder kan deze pagina openen." />;
    throw e;
  }
  const concept = versies.find((v) => v.status === "concept");
  return (
    <>
      <h1>KIS-beheer: checklijst compliance audit</h1>
      <p className="uitleg">
        Eén centrale checklijst voor alle klanten. Een gepubliceerde versie wijzigt niet meer. Wijzigen doe je in een nieuwe conceptversie
        (een kopie van de laatste versie); na publicatie volgen de concepten van alle bedrijven automatisch. Geopende en afgesloten audits
        houden hun versie. De inhoud van versie 1 is herschreven uit het voorbeeldwerkboek en moet nog inhoudelijk gevalideerd worden.
      </p>
      <table className="tabel">
        <thead><tr><th>Versie</th><th>Titel</th><th>Status</th><th>Eisen</th><th>Gepubliceerd</th></tr></thead>
        <tbody>
          {versies.map((v) => (
            <tr key={v.id}>
              <td><Link href={`/beheer/checklijst/${v.id}`}>Versie {v.versie}</Link></td>
              <td>{v.titel}</td>
              <td><span className={`status ${v.status === "concept" ? "status-concept" : "status-vastgesteld"}`}>{v.status === "concept" ? "Concept" : "Gepubliceerd"}</span></td>
              <td>{v.eisen}</td>
              <td>{v.gepubliceerdOp ? tijd(v.gepubliceerdOp) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {concept ? <p className="melding">Er is al een conceptversie: <Link href={`/beheer/checklijst/${concept.id}`}>versie {concept.versie}</Link>.</p> : (
        <ActieFormulier actie={nieuweChecklijstVersieActie} knop="Nieuwe conceptversie maken">
          <input type="hidden" name="soort" value="compliance" />
        </ActieFormulier>
      )}
    </>
  );
}
