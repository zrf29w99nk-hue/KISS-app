import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { lijstDocumenten, magBibliotheekBeheren } from "@/kern/documenten";
import { DOCUMENT_HOOFDSTUKKEN, DOCUMENT_STATUS_NAMEN, SOORT_SJABLOON, type DocumentStatus } from "@/kern/document-regels";
import { soortenVan } from "@/kern/document-soorten";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import { nieuwDocumentActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { BibliotheekTabs, DocumentenTabel, DocumentVelden, VersieVelden } from "@/components/Documenten";

type Zoek = Record<string, string | string[] | undefined>;
const een = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const LIMIET = 300;

/** Bibliotheek (stap 6): overzicht van alle documenten die de gebruiker mag zien, plus blanco sjablonen. */
export default async function Bibliotheek({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "bibliotheek"))) return <GeenToegangMelding tekst={`De bibliotheek zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx, "bibliotheek.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de bibliotheek." />;
  const sp = await searchParams;
  const beheer = magBibliotheekBeheren(ctx);
  const sjablonen = een(sp.weergave) === "sjablonen";
  const status = een(sp.status) as DocumentStatus | "";
  const filter = {
    zoek: een(sp.zoek), soort: sjablonen ? "" : een(sp.soort), hoofdstuk: een(sp.hoofdstuk),
    status: beheer || status !== "vervallen" ? status : "" as const,
  };
  const [documenten, soorten] = await Promise.all([
    lijstDocumenten(ctx, { ...filter, weergave: sjablonen ? "sjablonen" : "documenten", limiet: LIMIET }), soortenVan(ctx),
  ]);
  const gefilterd = !!(filter.zoek || filter.soort || filter.hoofdstuk || filter.status);
  const wis = sjablonen ? "/bibliotheek?weergave=sjablonen" : "/bibliotheek";

  return (
    <>
      <h1>Bibliotheek</h1>
      <BibliotheekTabs actief={sjablonen ? "sjablonen" : "documenten"} />
      <p className="uitleg">
        {sjablonen
          ? "Blanco sjablonen van " + ctx.bedrijf.naam + ". Download een sjabloon en vul het in; het ingevulde document laad je op als nieuw document."
          : `Alle documenten van ${ctx.bedrijf.naam}${beheer ? heeftRecht(ctx, "vertrouwelijk.lezen") ? ", ook concepten en vertrouwelijke documenten" : ", ook concepten (geen vertrouwelijke documenten)" : " met een geldende versie"}.`}
        {" "}De bibliotheek is een overzicht: een document dat ook in een ander hoofdstuk verschijnt, is hetzelfde document.
        {heeftRecht(ctx, "bibliotheek.instellingen") && <> <Link href="/bibliotheek/instellingen">Instellingen bibliotheek</Link></>}
      </p>

      <form className="filterbalk" method="get">
        {sjablonen && <input type="hidden" name="weergave" value="sjablonen" />}
        <label>Zoeken
          <input name="zoek" defaultValue={filter.zoek} placeholder="Woord uit titel of omschrijving, of nummer (DOC-2026-0001)" />
        </label>
        {!sjablonen && (
          <label>Soort
            <select name="soort" defaultValue={filter.soort}>
              <option value="">Alle</option>
              {soorten.filter((s) => s.code !== SOORT_SJABLOON).map((s) => <option key={s.code} value={s.code}>{s.naam}{s.actief ? "" : " (uitgeschakeld)"}</option>)}
            </select>
          </label>
        )}
        <label>Hoofdstuk
          <select name="hoofdstuk" defaultValue={filter.hoofdstuk}>
            <option value="">Alle</option>
            {DOCUMENT_HOOFDSTUKKEN.map((h) => <option key={h.code} value={h.code}>{h.naam}</option>)}
          </select>
        </label>
        {beheer && (
          <label>Status
            <select name="status" defaultValue={filter.status}>
              <option value="">Concept en geldig</option>
              {(Object.keys(DOCUMENT_STATUS_NAMEN) as DocumentStatus[]).map((s) => <option key={s} value={s}>{DOCUMENT_STATUS_NAMEN[s]}</option>)}
            </select>
          </label>
        )}
        <button className="knop" type="submit">Zoeken</button>
        {gefilterd && <Link href={wis}>Wissen</Link>}
      </form>

      {documenten.length === 0
        ? <p className="melding">{gefilterd ? "Geen documenten gevonden met deze zoekopdracht." : sjablonen ? "Nog geen sjablonen." : "Nog geen documenten."}</p>
        : <DocumentenTabel documenten={documenten} soorten={soorten} />}
      {documenten.length >= LIMIET && <p className="uitleg">Enkel de eerste {LIMIET} documenten worden getoond. Verfijn de zoekopdracht.</p>}

      {beheer && (
        <section className="vak vak-invoer">
          <h2>{sjablonen ? "Nieuw sjabloon opladen" : "Nieuw document opladen"}</h2>
          <ActieFormulier actie={nieuwDocumentActie} knop="Opladen">
            <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
            {sjablonen ? (
              <>
                <input type="hidden" name="soort" value={SOORT_SJABLOON} />
                <input type="hidden" name="hoofdstuk" value="bibliotheek" />
                <label>Titel <span className="verplicht">(verplicht)</span><input name="titel" required maxLength={200} /></label>
                <label>Omschrijving (optioneel)<textarea name="omschrijving" rows={2} maxLength={4000} /></label>
              </>
            ) : <DocumentVelden soorten={soorten} magVertrouwelijk={heeftRecht(ctx, "vertrouwelijk.lezen")} />}
            <VersieVelden extensies={TOEGELATEN_EXTENSIES} maxMb={MAX_GROOTTE / 1024 / 1024} eerste />
          </ActieFormulier>
        </section>
      )}
    </>
  );
}
