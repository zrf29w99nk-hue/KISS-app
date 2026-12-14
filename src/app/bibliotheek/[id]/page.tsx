import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { haalDocument } from "@/kern/documenten";
import {
  DOCUMENT_HOOFDSTUKKEN, DOCUMENT_STATUS_NAMEN, hoofdstukNaam, soortNaam, teHerzien, versieNaam, versieRol,
} from "@/kern/document-regels";
import { vandaag } from "@/kern/profiel-regels";
import { soortenVan } from "@/kern/document-soorten";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import {
  laatVervallenActie, nieuweVersieActie, opnieuwInGebruikActie, schrapConceptActie, versieDefinitiefActie, wijzigDocumentActie,
} from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { DocumentVelden, OndertekeningVelden, VersieVelden } from "@/components/Documenten";
import { ondertekenaars, SOORT_BELEIDSVERKLARING } from "@/kern/profiel-deel2";
import { datumNl } from "@/components/Profiel";
import { tijd } from "@/components/LogboekLijst";

const grootte = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const datum = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" });
const kanTonen = (mime: string) => mime.startsWith("image/") || mime === "application/pdf";

export default async function DocumentDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "bibliotheek"))) return <GeenToegangMelding tekst={`De bibliotheek zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx, "bibliotheek.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de bibliotheek." />;
  // Bestaat niet in dit bedrijf of niet zichtbaar voor jou: in beide gevallen "niet gevonden".
  const [d, soorten] = await Promise.all([haalDocument(ctx, id), soortenVan(ctx)]);
  if (!d) notFound();
  const b = ctx.bedrijf.id;
  const vervallen = d.status === "vervallen";
  const geldend = d.versies.find((v) => v.status === "definitief" && v.versienummer === d.geldendeVersie);
  const concept = d.versies.find((v) => v.status === "concept");
  // Stap 7: ondertekening tonen als ze ergens ingevuld is; invullen bij de beleidsverklaring.
  const metOndertekening = d.soort === SOORT_BELEIDSVERKLARING || d.versies.some((v) => v.ondertekendDoorId || v.ondertekendOp);
  const personen = d.magBeheren && d.soort === SOORT_BELEIDSVERKLARING ? await ondertekenaars(ctx) : [];
  const ondertekening = (v: { ondertekendDoorNaam: string | null; ondertekendOp: string | null }) =>
    v.ondertekendDoorNaam || v.ondertekendOp
      ? <>{v.ondertekendDoorNaam ?? "—"}{v.ondertekendOp && <><br /><span className="uitleg">{datumNl(v.ondertekendOp)}</span></>}</>
      : <span className="uitleg">—</span>;
  const plaatsen = DOCUMENT_HOOFDSTUKKEN.filter((h) => h.code === "bibliotheek" || h.code === d.hoofdstuk);

  return (
    <>
      <p><Link href={d.soort === "sjabloon" ? "/bibliotheek?weergave=sjablonen" : "/bibliotheek"}>← Bibliotheek</Link></p>
      <h1>{d.nummer} · {d.titel}</h1>

      {vervallen && (
        <div className="melding melding-gevaar">
          <p><strong>Vervallen</strong> op {tijd(d.vervallenOp!)} door {d.vervallenDoorNaam || "onbekend"}
            {d.vervallenReden && <>: {d.vervallenReden}</>}. Dit document is niet meer geldig.</p>
          <p className="uitleg">Enkel beheerders van de bibliotheek zien het nog. Alle versies blijven bewaard.</p>
          <ActieFormulier actie={opnieuwInGebruikActie} knop="Opnieuw in gebruik nemen" className="formulier-rij">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="documentId" value={d.id} />
          </ActieFormulier>
        </div>
      )}

      <dl className="kenmerken">
        <dt>Status</dt><dd><span className={`status status-${d.status}`}>{DOCUMENT_STATUS_NAMEN[d.status]}</span>
          {d.status === "concept" && <span className="uitleg"> · nog geen definitieve versie; enkel beheerders zien dit document</span>}</dd>
        <dt>Soort</dt><dd>{soortNaam(d.soort, soorten)}</dd>
        <dt>Getoond in</dt><dd>{plaatsen.map((h, i) => <span key={h.code}>{i > 0 && ", "}<Link href={h.pad}>{h.code === "bibliotheek" ? "Bibliotheek" : hoofdstukNaam(h.code)}</Link></span>)}
          <span className="uitleg"> · overal hetzelfde document {d.nummer}</span></dd>
        {d.vertrouwelijk && <><dt>Zichtbaarheid</dt><dd><span className="badge badge-vertrouwelijk">Vertrouwelijk</span> enkel voor wie de bibliotheek beheert</dd></>}
        {d.herzienTegen && (
          <><dt>Te herzien tegen</dt><dd>{datum(d.herzienTegen)}
            {teHerzien(d.herzienTegen, vandaag()) && !vervallen && <> <span className="badge badge-vertrouwelijk">Verstreken</span></>}</dd></>
        )}
        <dt>Aangemaakt</dt><dd>{tijd(d.aangemaaktOp)} door {d.auteur}</dd>
        {d.gewijzigdOp.getTime() !== d.aangemaaktOp.getTime() && <><dt>Laatst gewijzigd</dt><dd>{tijd(d.gewijzigdOp)} door {d.gewijzigdDoorNaam}</dd></>}
      </dl>
      {d.omschrijving && <><h2>Omschrijving</h2><p className="vrije-tekst">{d.omschrijving}</p></>}

      <h2>Geldende versie</h2>
      {geldend ? (
        <p>
          <strong>{versieNaam(geldend)}</strong> · <a href={`/bestanden/${geldend.bestandId}`}>{geldend.bestandNaam}</a>
          {kanTonen(geldend.mimeType) && <> · <a href={`/bestanden/${geldend.bestandId}?weergave=tonen`} target="_blank" rel="noopener">tonen</a></>}
          <span className="uitleg"> · {grootte(geldend.grootte)} · definitief sinds {tijd(geldend.definitiefOp!)}{geldend.definitiefDoorNaam && <> door {geldend.definitiefDoorNaam}</>}
            {(geldend.ondertekendDoorNaam || geldend.ondertekendOp) && <> · ondertekend{geldend.ondertekendDoorNaam && <> door {geldend.ondertekendDoorNaam}</>}{geldend.ondertekendOp && <> op {datumNl(geldend.ondertekendOp)}</>}</>}</span>
        </p>
      ) : <p className="uitleg">Nog geen definitieve versie.</p>}

      <h2>{d.magBeheren ? "Versies" : "Versie"}</h2>
      <p className="uitleg">
        {d.magBeheren
          ? "Een definitieve versie verandert nooit meer. Oudere versies blijven bewaard en raadpleegbaar voor beheerders van de bibliotheek. Concepten en geschrapte versies zie enkel jij en andere beheerders."
          : "Je ziet de geldende versie. Oudere versies worden bewaard door de beheerders van de bibliotheek."}</p>
      <table className="tabel">
        <thead><tr><th>Versie</th><th>Status</th><th>Bestand</th><th>Wijziging</th><th>Opgeladen</th><th>Vastgesteld</th>{metOndertekening && <th>Ondertekend</th>}{d.magBeheren && <th></th>}</tr></thead>
        <tbody>
          {d.versies.map((v) => (
            <tr key={v.id}>
              <td>{versieNaam(v)}</td>
              <td><span className={`status status-${v.status === "definitief" && v.versienummer !== d.geldendeVersie ? "vervangen" : v.status}`}>{versieRol(v, d.geldendeVersie)}</span></td>
              <td>
                <a href={`/bestanden/${v.bestandId}`}>{v.bestandNaam}</a>
                {kanTonen(v.mimeType) && <> · <a href={`/bestanden/${v.bestandId}?weergave=tonen`} target="_blank" rel="noopener">tonen</a></>}
                <br /><span className="vingerafdruk" title="SHA-256: vingerafdruk van de inhoud">{v.sha256.slice(0, 12)}…</span>
              </td>
              <td>{v.wijziging ? <span className="vrije-tekst">{v.wijziging}</span> : <span className="uitleg">—</span>}</td>
              <td>{tijd(v.aangemaaktOp)}<br /><span className="uitleg">{v.auteur}</span></td>
              <td>
                {v.definitiefOp && <>{tijd(v.definitiefOp)}<br /><span className="uitleg">{v.definitiefDoorNaam}{v.titelVastgesteld && v.titelVastgesteld !== d.titel && <> · titel toen: {v.titelVastgesteld}</>}</span></>}
                {v.geschraptOp && <>Geschrapt {tijd(v.geschraptOp)}<br /><span className="uitleg">{v.geschraptDoorNaam}</span></>}
                {v.status === "concept" && <span className="uitleg">—</span>}
              </td>
              {metOndertekening && <td>{ondertekening(v)}</td>}
              {d.magBeheren && (
                <td>
                  {v.status === "concept" && !vervallen && (
                    <>
                      <ActieFormulier actie={versieDefinitiefActie} knop="Definitief maken" className={personen.length > 0 || d.soort === SOORT_BELEIDSVERKLARING ? "formulier" : "formulier-rij inline"}>
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="documentId" value={d.id} />
                        <input type="hidden" name="versieId" value={v.id} />
                        {d.soort === SOORT_BELEIDSVERKLARING && <OndertekeningVelden personen={personen} compact />}
                      </ActieFormulier>
                      <ActieFormulier actie={schrapConceptActie} knop="Schrappen" className="formulier-rij inline" gevaar>
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="documentId" value={d.id} />
                        <input type="hidden" name="versieId" value={v.id} />
                      </ActieFormulier>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {d.magBeheren && !vervallen && (
        <>
          <section className="vak vak-invoer">
            <h2>Nieuwe versie opladen</h2>
            {concept
              ? <p className="melding">Er staat al een concept klaar ({versieNaam(concept)}). Maak het definitief of schrap het voor je een nieuwe versie oplaadt.</p>
              : (
                <ActieFormulier actie={nieuweVersieActie} knop="Versie opladen">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="documentId" value={d.id} />
                  <VersieVelden extensies={TOEGELATEN_EXTENSIES} maxMb={MAX_GROOTTE / 1024 / 1024} />
                  {d.soort === SOORT_BELEIDSVERKLARING && <OndertekeningVelden personen={personen} />}
                </ActieFormulier>
              )}
          </section>

          <details>
            <summary>Gegevens van het document wijzigen</summary>
            <p className="uitleg">Dit zijn actuele gegevens; de versies zelf veranderen niet. Elke wijziging staat in het activiteitenlog.</p>
            <ActieFormulier actie={wijzigDocumentActie} knop="Bewaren">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="documentId" value={d.id} />
              <DocumentVelden waarde={d} soorten={soorten} magVertrouwelijk={heeftRecht(ctx, "vertrouwelijk.lezen")} />
            </ActieFormulier>
          </details>

          <details>
            <summary>Document laten vervallen</summary>
            <p className="uitleg">Vervallen = niet meer geldig (bv. vervangen door een ander document). Gewone gebruikers zien het dan niet meer;
              alle versies blijven bewaard en je kan het later opnieuw in gebruik nemen.</p>
            <ActieFormulier actie={laatVervallenActie} knop="Laten vervallen" gevaar>
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="documentId" value={d.id} />
              <label>Reden (optioneel)<input name="reden" maxLength={500} /></label>
            </ActieFormulier>
          </details>
        </>
      )}
    </>
  );
}
