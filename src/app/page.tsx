import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { lijstLogboek } from "@/kern/logboek";
import { aantalOpenTaken } from "@/kern/acties";
import { categorieenVan } from "@/kern/logboek-categorieen";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import { snelleInvoer } from "@/app/acties";
import { SnelleInvoer } from "@/components/LogboekFormulieren";
import { LogboekLijst } from "@/components/LogboekLijst";

export default async function Beginscherm() {
  const ctx = await actiefBedrijf();
  const magInvoeren = heeftRecht(ctx, "logboek.invoeren");
  const [recent, categorieen] = magInvoeren
    ? await Promise.all([lijstLogboek(ctx, { enkelEigen: true, limiet: 5 }), categorieenVan(ctx)])
    : [[], []];
  const taken = await aantalOpenTaken(ctx);
  return (
    <>
      <h1>Beginscherm</h1>
      <p>Je werkt in <strong>{ctx.bedrijf.naam}</strong>.</p>
      <div className="raster raster-begin">
        <section className="vak vak-invoer">
          <h2>Snelle invoer</h2>
          <p className="uitleg">Een vaststelling, suggestie, incident, vraag of agendapunt? Een titel volstaat.</p>
          {magInvoeren
            ? <SnelleInvoer actie={snelleInvoer} bedrijfId={ctx.bedrijf.id}
                regels={{ maxGrootte: MAX_GROOTTE, extensies: TOEGELATEN_EXTENSIES }} categorieen={categorieen} />
            : <p>Je hebt geen recht om logboekitems in te voeren.</p>}
        </section>
        <section className="vak">
          <h2>Mijn taken</h2>
          {taken.open === 0
            ? <p className="uitleg">Je hebt geen lopende taken.</p>
            : <p>Je hebt <strong>{taken.open}</strong> lopende {taken.open === 1 ? "taak" : "taken"}
                {taken.verstreken > 0 && <>, waarvan <strong>{taken.verstreken}</strong> met verstreken deadline</>}.</p>}
          <p><Link href="/taken">Naar Mijn taken</Link></p>
        </section>
        <section className="vak"><h2>Preventieagenda</h2><p className="uitleg">In opbouw (stap 9).</p></section>
        <section className="vak"><h2>Dashboard</h2><p className="uitleg">In opbouw (stap 14).</p></section>
      </div>
      {magInvoeren && (
        <section>
          <h2>Mijn laatste invoer</h2>
          {recent.length === 0
            ? <p className="uitleg">Je hebt nog niets ingevoerd.</p>
            : <LogboekLijst items={recent} categorieen={categorieen} metAuteur={false} />}
          <p><Link href="/logboek">{heeftRecht(ctx, "logboek.lezen") ? "Naar het volledige logboek" : "Al mijn logboekitems"}</Link></p>
        </section>
      )}
    </>
  );
}
