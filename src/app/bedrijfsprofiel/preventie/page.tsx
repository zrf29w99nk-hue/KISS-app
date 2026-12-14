import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { leesExterneOrganisaties } from "@/kern/profiel-deel2";
import { EXTERNE_ROLLEN, EXTERNE_SOORTEN, externeRolNaam, externeSoortNaam, toonOndernemingsnummer, vandaag } from "@/kern/profiel-regels";
import {
  beeindigExternContactActie, beeindigExterneOrganisatieActie, maakExternContactActie, maakExterneOrganisatieActie,
  wijzigExterneOrganisatieActie,
} from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { adres, datumNl, ProfielTabs, RollenPerPlaats } from "@/components/Profiel";

type Organisatie = Awaited<ReturnType<typeof leesExterneOrganisaties>>[number];

function OrganisatieVelden({ o }: { o?: Organisatie }) {
  return (
    <>
      <label>Soort <span className="verplicht">(verplicht)</span>
        <select name="soort" required defaultValue={o?.soort ?? ""}>
          <option value="" disabled>Kies een soort</option>
          {EXTERNE_SOORTEN.map((s) => <option key={s.code} value={s.code}>{s.naam}</option>)}
        </select>
      </label>
      <label>Naam <span className="verplicht">(verplicht)</span><input name="naam" required maxLength={200} defaultValue={o?.naam ?? ""} /></label>
      <label>Ondernemingsnummer<input name="ondernemingsnummer" maxLength={20} placeholder="0123.456.749"
        defaultValue={o?.ondernemingsnummer ? toonOndernemingsnummer(o.ondernemingsnummer) : ""} /></label>
      <label>Aansluitings-, klant- of polisnummer<input name="klantnummer" maxLength={100} defaultValue={o?.klantnummer ?? ""} /></label>
      <label>Straat en nummer<input name="adresStraat" maxLength={200} defaultValue={o?.adresStraat ?? ""} /></label>
      <label>Postcode<input name="adresPostcode" maxLength={20} defaultValue={o?.adresPostcode ?? ""} /></label>
      <label>Gemeente<input name="adresGemeente" maxLength={100} defaultValue={o?.adresGemeente ?? ""} /></label>
      <label>Telefoon<input name="telefoon" maxLength={50} defaultValue={o?.telefoon ?? ""} /></label>
      <label>E-mail<input name="email" type="email" maxLength={254} defaultValue={o?.email ?? ""} /></label>
      <label>Website<input name="website" maxLength={300} defaultValue={o?.website ?? ""} /></label>
      <label>Opmerking<textarea name="opmerking" rows={2} maxLength={2000} defaultValue={o?.opmerking ?? ""} /></label>
      {!o && <label>Samenwerking sinds<input type="date" name="van" defaultValue={vandaag()} /></label>}
    </>
  );
}

/** Interne preventieorganisatie (bestaande rollen) en externe organisaties met contactpersonen. */
export default async function Preventieorganisatie({ searchParams }: { searchParams: Promise<{ historiek?: string }> }) {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const metHistoriek = (await searchParams).historiek === "ja";
  const [p, organisaties] = await Promise.all([leesProfiel(ctx), leesExterneOrganisaties(ctx, { metHistoriek })]);
  const beheer = magProfielWijzigen(ctx);
  const b = ctx.bedrijf.id;
  const vandaagD = vandaag();
  const lopend = (x: { tot: string | null }) => x.tot === null || x.tot >= vandaagD;

  return (
    <>
      <h1>Preventieorganisatie</h1>
      <ProfielTabs actief="preventie" />
      <p className="uitleg">
        Wie in en rond het bedrijf een rol speelt in het preventiebeleid. KIS toont wat ingevuld is en beoordeelt niet of de
        organisatie wettelijk volledig is. De lijsten van rollen en soorten zijn een hulpmiddel (te valideren door de preventieadviseur).
      </p>

      <h2>Intern</h2>
      <p className="uitleg">
        Dezelfde rollen als bij &quot;Personen en rollen&quot;, per vestiging. Een rol toekennen of beëindigen doe je
        {beheer ? <> op de pagina van de <Link href="/bedrijfsprofiel/personen">persoon</Link>.</> : " op de pagina van de persoon."}
      </p>
      <RollenPerPlaats groep="preventie" toewijzingen={p.toewijzingen} eenheden={p.eenheden} />

      <h2>Extern</h2>
      <p className="uitleg">
        Externe diensten en partners, met hun contactpersonen. Wissel je van dienst, beëindig dan de samenwerking en voeg de nieuwe toe:
        de oude blijft in de historiek.{" "}
        {metHistoriek ? <Link href="/bedrijfsprofiel/preventie">Enkel lopende tonen</Link> : <Link href="/bedrijfsprofiel/preventie?historiek=ja">Ook beëindigde tonen</Link>}
      </p>
      {organisaties.length === 0 && <p className="uitleg">Nog geen externe organisaties.</p>}
      {organisaties.map((o) => (
        <section key={o.id} className="vak" style={{ marginBottom: "1rem" }}>
          <h3 style={{ marginTop: 0 }}>{o.naam} <span className="badge">{externeSoortNaam(o.soort)}</span>
            {!lopend(o) && <> <span className="badge">Beëindigd {datumNl(o.tot)}</span></>}</h3>
          <dl className="kenmerken">
            {o.ondernemingsnummer && <><dt>Ondernemingsnummer</dt><dd>BE {toonOndernemingsnummer(o.ondernemingsnummer)}</dd></>}
            {o.klantnummer && <><dt>Aansluitings-/klantnummer</dt><dd>{o.klantnummer}</dd></>}
            {adres(o) && <><dt>Adres</dt><dd>{adres(o)}</dd></>}
            {o.telefoon && <><dt>Telefoon</dt><dd>{o.telefoon}</dd></>}
            {o.email && <><dt>E-mail</dt><dd><a href={`mailto:${o.email}`}>{o.email}</a></dd></>}
            {o.website && <><dt>Website</dt><dd><a href={o.website} target="_blank" rel="noopener noreferrer">{o.website}</a></dd></>}
            <dt>Periode</dt><dd>sinds {datumNl(o.van)}{o.tot && <> tot {datumNl(o.tot)}</>}</dd>
            {o.opmerking && <><dt>Opmerking</dt><dd className="vrije-tekst">{o.opmerking}</dd></>}
          </dl>
          <h4>Contactpersonen</h4>
          {o.contacten.length === 0 ? <p className="uitleg">Geen contactpersonen.</p> : (
            <table className="tabel">
              <thead><tr><th>Naam</th><th>Rol</th><th>Contact</th><th>Periode</th>{beheer && <th></th>}</tr></thead>
              <tbody>
                {o.contacten.map((k) => (
                  <tr key={k.id}>
                    <td>{k.naam}</td>
                    <td>{externeRolNaam(k.rol, k.omschrijving)}</td>
                    <td>{[k.telefoon, k.email].filter(Boolean).join(" · ")}</td>
                    <td className="nowrap">{datumNl(k.van)}{k.tot ? ` – ${datumNl(k.tot)}` : " – lopend"}</td>
                    {beheer && <td>{k.tot === null && (
                      <details className="verwijderen" style={{ margin: 0 }}>
                        <summary>Beëindigen</summary>
                        <ActieFormulier actie={beeindigExternContactActie} knop="Beëindigen" className="formulier-rij" gevaar>
                          <input type="hidden" name="bedrijfId" value={b} />
                          <input type="hidden" name="contactId" value={k.id} />
                          <input type="date" name="tot" defaultValue={vandaagD} min={k.van} aria-label="Einddatum" />
                        </ActieFormulier>
                      </details>
                    )}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {beheer && o.tot === null && (
            <>
              <details>
                <summary>Contactpersoon toevoegen</summary>
                <ActieFormulier actie={maakExternContactActie} knop="Toevoegen">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="organisatieId" value={o.id} />
                  <label>Naam <span className="verplicht">(verplicht)</span><input name="naam" required maxLength={200} /></label>
                  <label>Rol
                    <select name="rol" required defaultValue="">
                      <option value="" disabled>Kies een rol</option>
                      {EXTERNE_ROLLEN.map((r) => <option key={r.code} value={r.code}>{r.naam}</option>)}
                    </select>
                  </label>
                  <label>Omschrijving of specialisatie (verplicht bij &quot;Andere rol&quot;)<input name="omschrijving" maxLength={200} placeholder="Bv. ergonomie, psychosociale aspecten" /></label>
                  <label>Telefoon (werk)<input name="telefoon" maxLength={50} /></label>
                  <label>E-mail (werk)<input name="email" type="email" maxLength={254} /></label>
                  <label>Sinds<input type="date" name="van" defaultValue={vandaagD} /></label>
                  <p className="uitleg">Enkel werkgegevens. Iedereen die het bedrijfsprofiel mag zien, ziet deze gegevens.</p>
                </ActieFormulier>
              </details>
              <details>
                <summary>Gegevens wijzigen</summary>
                <ActieFormulier actie={wijzigExterneOrganisatieActie} knop="Bewaren">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="organisatieId" value={o.id} />
                  <OrganisatieVelden o={o} />
                </ActieFormulier>
              </details>
              <details className="verwijderen">
                <summary>Samenwerking beëindigen</summary>
                <ActieFormulier actie={beeindigExterneOrganisatieActie} knop="Beëindigen" gevaar>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="organisatieId" value={o.id} />
                  <label>Einddatum<input type="date" name="tot" defaultValue={vandaagD} min={o.van} /></label>
                  <p className="uitleg">De lopende contactpersonen worden mee beëindigd. Alles blijft in de historiek.</p>
                </ActieFormulier>
              </details>
            </>
          )}
        </section>
      ))}
      {beheer && (
        <details>
          <summary>Externe organisatie toevoegen</summary>
          <ActieFormulier actie={maakExterneOrganisatieActie} knop="Toevoegen">
            <input type="hidden" name="bedrijfId" value={b} />
            <OrganisatieVelden />
          </ActieFormulier>
        </details>
      )}
    </>
  );
}
