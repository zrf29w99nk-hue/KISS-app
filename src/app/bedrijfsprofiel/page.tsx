import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { eenheidBoom, eenheidPad, leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { CATEGORIEEN_ONDERNEMING, categorieNaam, IPA_OPLEIDINGSNIVEAUS, opleidingsniveauNaam, EENHEID_NAMEN, PERSOON_ROLLEN, ROL_GROEPEN, rolNaam, toonOndernemingsnummer, VENNOOTSCHAPSVORMEN, type EenheidSoort } from "@/kern/profiel-regels";
import { beeindigNaceActie, bewaarIdentiteit, bewaarKenmerken, hoofdactiviteitActie, voegNaceToeActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { adres, ProfielTabs } from "@/components/Profiel";
import { DocumentenTabel } from "@/components/Documenten";
import { documentenVanHoofdstuk, magBibliotheekBeheren } from "@/kern/documenten";
import { soortenVan } from "@/kern/document-soorten";
import { leesBeleidsverklaring, ondertekenaars } from "@/kern/profiel-deel2";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import { versieNaam } from "@/kern/document-regels";
import { nieuweBeleidsverklaringActie } from "@/app/acties";
import { OndertekeningVelden, VersieVelden } from "@/components/Documenten";
import { datumNl } from "@/components/Profiel";

/** Bedrijfsprofiel deel I: overzicht, identiteit, NACE-codes en "wie doet wat". */
export default async function Bedrijfsprofiel() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const toonDocumenten = heeftRecht(ctx, "bibliotheek.lezen");
  const bvBeheer = toonDocumenten && magBibliotheekBeheren(ctx);
  const [p, basisdocumenten, soorten, bv, personenKeuze] = await Promise.all([
    leesProfiel(ctx), toonDocumenten ? documentenVanHoofdstuk(ctx, "bedrijfsprofiel") : Promise.resolve([]),
    toonDocumenten ? soortenVan(ctx) : Promise.resolve([]),
    leesBeleidsverklaring(ctx), bvBeheer ? ondertekenaars(ctx) : Promise.resolve([]),
  ]);
  const bvGeldend = bv?.versies.find((v) => v.status === "definitief" && v.versienummer === bv.geldendeVersie);
  const bvConcept = bv?.versies.find((v) => v.status === "concept");
  const beheer = magProfielWijzigen(ctx);
  const b = p.bedrijf;
  const id = ctx.bedrijf.id;
  const vormIsLijst = !b.vennootschapsvorm || (VENNOOTSCHAPSVORMEN as readonly string[]).includes(b.vennootschapsvorm);
  const actieveEenheden = p.eenheden.filter((e) => !e.opgehevenOp);
  const actievePersonen = p.personen.filter((x) => !x.inactiefOp);
  const leeg = <span className="uitleg">Niet ingevuld</span>;

  return (
    <>
      <h1>Bedrijfsprofiel</h1>
      <ProfielTabs actief="overzicht" />
      <p className="uitleg">
        De centrale bron voor de gegevens van {b.naam}. Andere hoofdstukken tonen deze gegevens, ze kopiëren ze niet.
        {beheer ? " Jij kan het profiel wijzigen." : " Je kan het profiel bekijken, niet wijzigen."}
      </p>

      {toonDocumenten && (
        <section className="vak" style={{ marginBottom: "1rem" }}>
          <h2>Beleidsverklaring</h2>
          {bvGeldend ? (
            <p>
              <a href={`/bestanden/${bvGeldend.bestandId}?weergave=tonen`} target="_blank" rel="noopener">Geldende beleidsverklaring</a>
              {" "}<span className="uitleg">({versieNaam(bvGeldend)}{bvGeldend.ondertekendDoorNaam && <>, ondertekend door {bvGeldend.ondertekendDoorNaam}</>}
                {bvGeldend.ondertekendOp && <> op {datumNl(bvGeldend.ondertekendOp)}</>})</span>
              {" · "}<Link href={`/bibliotheek/${bv!.id}`}>{bv!.magBeheren ? "Alle versies" : "Details"}</Link>
            </p>
          ) : <p className="uitleg">{bv ? "Er is nog geen definitieve versie." : "Nog geen beleidsverklaring."}{bv && bv.magBeheren && <> <Link href={`/bibliotheek/${bv.id}`}>Naar het concept</Link></>}</p>}
          <p className="uitleg">Dit is een document uit de bibliotheek met versies: een nieuwe versie vervangt de vorige, die raadpleegbaar blijft.
            KIS beoordeelt de inhoud niet.</p>
          {bvBeheer && bvConcept && bvGeldend && (
            <p className="melding">Er staat een nieuw concept klaar ({versieNaam(bvConcept)}). <Link href={`/bibliotheek/${bv!.id}`}>Maak het definitief of schrap het</Link>.</p>
          )}
          {bvBeheer && !bvConcept && (
            <details>
              <summary>{bv ? "Nieuwe versie van de beleidsverklaring" : "Beleidsverklaring opladen"}</summary>
              <ActieFormulier actie={nieuweBeleidsverklaringActie} knop="Bewaren">
                <input type="hidden" name="bedrijfId" value={id} />
                <VersieVelden extensies={TOEGELATEN_EXTENSIES} maxMb={MAX_GROOTTE / 1024 / 1024} eerste={!bv} />
                <OndertekeningVelden personen={personenKeuze} />
              </ActieFormulier>
            </details>
          )}
        </section>
      )}

      <h2>Bedrijfsgegevens</h2>
      <dl className="kenmerken">
        <dt>Naam</dt><dd>{b.naam}</dd>
        <dt>Vennootschapsvorm</dt><dd>{b.vennootschapsvorm || leeg}</dd>
        <dt>Ondernemingsnummer</dt><dd>{b.ondernemingsnummer ? `BE ${toonOndernemingsnummer(b.ondernemingsnummer)}` : leeg}</dd>
        <dt>Adres</dt><dd>{adres(b) || leeg}</dd>
        <dt>Telefoon</dt><dd>{b.telefoon || leeg}</dd>
        <dt>E-mail</dt><dd>{b.email || leeg}</dd>
        <dt>Website</dt><dd>{b.website ? <a href={b.website} target="_blank" rel="noopener noreferrer">{b.website}</a> : leeg}</dd>
        <dt>Activiteiten</dt><dd className="vrije-tekst">{b.activiteiten || leeg}</dd>
      </dl>
      {beheer && (
        <details>
          <summary>Bedrijfsgegevens wijzigen</summary>
          <ActieFormulier actie={bewaarIdentiteit} knop="Bewaren">
            <input type="hidden" name="bedrijfId" value={id} />
            <label>Naam <span className="verplicht">(verplicht)</span><input name="naam" defaultValue={b.naam} required maxLength={200} /></label>
            <label>Vennootschapsvorm
              <select name="vennootschapsvorm" defaultValue={vormIsLijst ? (b.vennootschapsvorm ?? "") : "andere"}>
                <option value="">Niet ingevuld</option>
                {VENNOOTSCHAPSVORMEN.map((v) => <option key={v} value={v}>{v}</option>)}
                <option value="andere">Andere (hieronder invullen)</option>
              </select>
            </label>
            <label>Andere vennootschapsvorm<input name="vennootschapsvormAndere" defaultValue={vormIsLijst ? "" : b.vennootschapsvorm ?? ""} maxLength={100} /></label>
            <label>Ondernemingsnummer (= btw-nummer zonder BE)
              <input name="ondernemingsnummer" defaultValue={b.ondernemingsnummer ? toonOndernemingsnummer(b.ondernemingsnummer) : ""} placeholder="0123.456.749" maxLength={20} />
              <span className="uitleg">KIS controleert de vorm en het controlegetal, niet of het nummer in de KBO bestaat.</span>
            </label>
            <label>Straat en nummer<input name="adresStraat" defaultValue={b.adresStraat ?? ""} maxLength={200} /></label>
            <label>Postcode<input name="adresPostcode" defaultValue={b.adresPostcode ?? ""} maxLength={20} /></label>
            <label>Gemeente<input name="adresGemeente" defaultValue={b.adresGemeente ?? ""} maxLength={100} /></label>
            <label>Land<input name="adresLand" defaultValue={b.adresLand ?? "België"} maxLength={100} /></label>
            <label>Telefoon<input name="telefoon" defaultValue={b.telefoon ?? ""} maxLength={50} /></label>
            <label>Algemeen e-mailadres<input name="email" type="email" defaultValue={b.email ?? ""} maxLength={254} /></label>
            <label>Website<input name="website" defaultValue={b.website ?? ""} maxLength={300} placeholder="www.voorbeeld.be" /></label>
            <label>Activiteiten (korte omschrijving)<textarea name="activiteiten" rows={4} defaultValue={b.activiteiten ?? ""} maxLength={4000} /></label>
          </ActieFormulier>
        </details>
      )}

      <h2>Kenmerken voor GPP en JAP</h2>
      <dl className="kenmerken">
        <dt>Aantal werknemers</dt><dd>{b.aantalWerknemers ?? leeg}</dd>
        <dt>Categorie onderneming</dt><dd>{categorieNaam(b.categorieOnderneming) ?? leeg}</dd>
        <dt>Opleidingsniveau interne preventieadviseur</dt><dd>{opleidingsniveauNaam(b.ipaOpleidingsniveau) ?? leeg}</dd>
      </dl>
      {beheer && (
        <details>
          <summary>Kenmerken wijzigen</summary>
          <ActieFormulier actie={bewaarKenmerken} knop="Bewaren">
            <input type="hidden" name="bedrijfId" value={id} />
            <label>Aantal werknemers<input name="aantalWerknemers" type="number" min={0} defaultValue={b.aantalWerknemers ?? ""} /></label>
            <label>Categorie onderneming (Codex boek II, te valideren: KIS berekent de categorie niet)
              <select name="categorieOnderneming" defaultValue={b.categorieOnderneming ?? ""}>
                <option value="">Niet ingevuld</option>
                {CATEGORIEEN_ONDERNEMING.map((c) => <option key={c.code} value={c.code}>{c.naam}</option>)}
              </select>
            </label>
            <label>Opleidingsniveau interne preventieadviseur (te valideren)
              <select name="ipaOpleidingsniveau" defaultValue={b.ipaOpleidingsniveau ?? ""}>
                <option value="">Niet ingevuld</option>
                {IPA_OPLEIDINGSNIVEAUS.map((c) => <option key={c.code} value={c.code}>{c.naam}</option>)}
              </select>
            </label>
          </ActieFormulier>
        </details>
      )}

      <h2>NACE-codes</h2>
      <p className="uitleg">
        Eén of meer codes volgens de NACE-BEL-nomenclatuur (sinds 2025: NACE-BEL 2025). KIS controleert enkel de vorm; neem de codes
        over uit de KBO. Een code verwijderen kan niet, beëindigen wel (ze blijft in de historiek).
      </p>
      {p.nace.length === 0 ? <p className="uitleg">Nog geen NACE-codes.</p> : (
        <table className="tabel">
          <thead><tr><th>Code</th><th>Omschrijving</th><th></th>{beheer && <th></th>}</tr></thead>
          <tbody>
            {p.nace.map((n) => (
              <tr key={n.id}>
                <td className="nowrap">{n.code}</td>
                <td>{n.omschrijving}</td>
                <td>{n.hoofdactiviteit ? <span className="badge">Hoofdactiviteit</span> : beheer && (
                  <ActieFormulier actie={hoofdactiviteitActie} knop="Maak hoofdactiviteit" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={id} /><input type="hidden" name="naceId" value={n.id} />
                  </ActieFormulier>
                )}</td>
                {beheer && (
                  <td>
                    <ActieFormulier actie={beeindigNaceActie} knop="Beëindigen" className="formulier-rij" gevaar>
                      <input type="hidden" name="bedrijfId" value={id} /><input type="hidden" name="naceId" value={n.id} />
                    </ActieFormulier>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {beheer && (
        <details>
          <summary>NACE-code toevoegen</summary>
          <ActieFormulier actie={voegNaceToeActie} knop="Toevoegen">
            <input type="hidden" name="bedrijfId" value={id} />
            <label>Code <span className="verplicht">(verplicht)</span><input name="code" required placeholder="43.210" maxLength={10} /></label>
            <label>Omschrijving (optioneel)<input name="omschrijving" maxLength={300} /></label>
            <label className="vinkje"><input type="checkbox" name="hoofdactiviteit" value="ja" /> Hoofdactiviteit</label>
          </ActieFormulier>
        </details>
      )}

      <h2>Vestigingen en afdelingen</h2>
      {actieveEenheden.length === 0 ? <p className="uitleg">Nog geen vestigingen of afdelingen.</p> : (
        <ul>
          {eenheidBoom(actieveEenheden).map(({ eenheid: e, diepte }) => (
            <li key={e.id} style={{ marginLeft: `${diepte * 1.5}rem` }}>
              {e.naam} <span className="uitleg">({EENHEID_NAMEN[e.soort as EenheidSoort] ?? e.soort}{e.adresGemeente ? `, ${e.adresGemeente}` : ""})</span>
            </li>
          ))}
        </ul>
      )}
      <p><Link href="/bedrijfsprofiel/eenheden">{beheer ? "Vestigingen en afdelingen beheren" : "Details"}</Link></p>

      <h2>Wie doet wat</h2>
      <p className="uitleg">
        Lopende rollen van personen. Een persoon met meerdere rollen staat één keer in de personenlijst en verschijnt hier bij elke
        rol. De lijst van rollen is een hulpmiddel, geen opsomming van wettelijke verplichtingen.
      </p>
      {ROL_GROEPEN.map((g) => {
        const rollen = PERSOON_ROLLEN.filter((r) => r.groep === g.code);
        const rijen = p.toewijzingen.filter((t) => rollen.some((r) => r.code === t.rol));
        return (
          <section key={g.code}>
            <h3>{g.naam}</h3>
            {rijen.length === 0 ? <p className="uitleg">Niemand toegewezen.</p> : (
              <table className="tabel">
                <thead><tr><th>Rol</th><th>Persoon</th><th>Voor</th></tr></thead>
                <tbody>
                  {rijen.sort((a, z) => PERSOON_ROLLEN.findIndex((r) => r.code === a.rol) - PERSOON_ROLLEN.findIndex((r) => r.code === z.rol))
                    .map((t) => (
                      <tr key={t.id}>
                        <td>{rolNaam(t.rol, t.omschrijving)}</td>
                        <td><Link href={`/bedrijfsprofiel/personen/${t.persoonId}`}>{t.persoonNaam}</Link></td>
                        <td>{t.eenheidId ? eenheidPad(t.eenheidId, p.eenheden) : <span className="uitleg">Heel het bedrijf</span>}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
      {toonDocumenten && (
        <>
          <h2>Basisdocumenten</h2>
          <p className="uitleg">
            Documenten uit de bibliotheek die als basisdocument getoond worden (bv. arbeidsreglement, onthaalbrochure).
            Het is telkens hetzelfde document als in de bibliotheek, geen kopie.
            {magBibliotheekBeheren(ctx) && <> Een basisdocument toevoegen doe je in de <Link href="/bibliotheek">bibliotheek</Link> (&quot;Ook tonen in: Bedrijfsprofiel&quot;).</>}
          </p>
          {basisdocumenten.length === 0 ? <p className="uitleg">Nog geen basisdocumenten.</p> : <DocumentenTabel documenten={basisdocumenten} soorten={soorten} />}
        </>
      )}
      <p>
        <Link href="/bedrijfsprofiel/personen">Alle personen ({actievePersonen.length})</Link>
        {" · "}<Link href="/bedrijfsprofiel/organigram">Organigram</Link>
        {" · "}<Link href="/bedrijfsprofiel/preventie">Preventieorganisatie</Link>
        {" · "}<Link href="/bedrijfsprofiel/nood">Noodorganisatie</Link>
      </p>
    </>
  );
}
