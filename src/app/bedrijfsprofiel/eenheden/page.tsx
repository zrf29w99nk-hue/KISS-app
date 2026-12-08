import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { eenheidBoom, eenheidPad, leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { EENHEID_NAMEN, rolNaam, type EenheidSoort } from "@/kern/profiel-regels";
import { hefEenheidOpActie, maakEenheidActie, wijzigEenheidActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { adres, ProfielTabs } from "@/components/Profiel";

type Eenheid = Awaited<ReturnType<typeof leesProfiel>>["eenheden"][number];

function Bovenliggende({ eenheden, waarde, zelf }: { eenheden: Eenheid[]; waarde?: string | null; zelf?: string }) {
  return (
    <label>Hangt onder (optioneel)
      <select name="bovenliggendeId" defaultValue={waarde ?? ""}>
        <option value="">Rechtstreeks onder het bedrijf</option>
        {eenheden.filter((e) => !e.opgehevenOp && e.id !== zelf).map((e) => (
          <option key={e.id} value={e.id}>{eenheidPad(e.id, eenheden)} ({EENHEID_NAMEN[e.soort as EenheidSoort]})</option>
        ))}
      </select>
    </label>
  );
}

function Velden({ e }: { e?: Eenheid }) {
  return (
    <>
      <label>Naam <span className="verplicht">(verplicht)</span><input name="naam" required maxLength={200} defaultValue={e?.naam} /></label>
      <label>Straat en nummer (optioneel)<input name="adresStraat" maxLength={200} defaultValue={e?.adresStraat ?? ""} /></label>
      <label>Postcode<input name="adresPostcode" maxLength={20} defaultValue={e?.adresPostcode ?? ""} /></label>
      <label>Gemeente<input name="adresGemeente" maxLength={100} defaultValue={e?.adresGemeente ?? ""} /></label>
      <label>Opmerking (optioneel)<textarea name="opmerking" rows={2} maxLength={2000} defaultValue={e?.opmerking ?? ""} /></label>
    </>
  );
}

/** Vestigingen en afdelingen: expliciete boom, opheffen in plaats van verwijderen. */
export default async function Eenheden() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const p = await leesProfiel(ctx);
  const beheer = magProfielWijzigen(ctx);
  const id = ctx.bedrijf.id;
  const actief = p.eenheden.filter((e) => !e.opgehevenOp);
  const opgeheven = p.eenheden.filter((e) => e.opgehevenOp);

  return (
    <>
      <h1>Vestigingen en afdelingen</h1>
      <ProfielTabs actief="eenheden" />
      <p className="uitleg">
        Een vestiging staat rechtstreeks onder het bedrijf. Een afdeling kan onder een vestiging of onder een andere afdeling
        hangen. Opheffen kan pas als er geen actieve afdelingen of lopende rollen meer onder hangen; de gegevens blijven bewaard.
      </p>

      {actief.length === 0 && <p className="melding">Nog geen vestigingen of afdelingen.</p>}
      {eenheidBoom(actief).map(({ eenheid: e, diepte }) => {
        const rollen = p.toewijzingen.filter((t) => t.eenheidId === e.id);
        return (
          <section key={e.id} className="vak" style={{ marginLeft: `${diepte * 1.5}rem`, marginBottom: ".75rem" }}>
            <h3>{e.naam} <span className="badge">{EENHEID_NAMEN[e.soort as EenheidSoort]}</span></h3>
            {adres(e) && <p>{adres(e)}</p>}
            {e.opmerking && <p className="uitleg vrije-tekst">{e.opmerking}</p>}
            {rollen.length > 0 && (
              <p className="uitleg">
                Rollen: {rollen.map((t, i) => (
                  <span key={t.id}>{i > 0 && ", "}{rolNaam(t.rol, t.omschrijving)}: <Link href={`/bedrijfsprofiel/personen/${t.persoonId}`}>{t.persoonNaam}</Link></span>
                ))}
              </p>
            )}
            {beheer && (
              <details>
                <summary>Wijzigen of opheffen</summary>
                <ActieFormulier actie={wijzigEenheidActie} knop="Bewaren">
                  <input type="hidden" name="bedrijfId" value={id} />
                  <input type="hidden" name="eenheidId" value={e.id} />
                  <Velden e={e} />
                  {e.soort === "afdeling" && <Bovenliggende eenheden={p.eenheden} waarde={e.bovenliggendeId} zelf={e.id} />}
                </ActieFormulier>
                <ActieFormulier actie={hefEenheidOpActie} knop={`${EENHEID_NAMEN[e.soort as EenheidSoort]} opheffen`} className="formulier-rij" gevaar>
                  <input type="hidden" name="bedrijfId" value={id} />
                  <input type="hidden" name="eenheidId" value={e.id} />
                  <input type="hidden" name="opheffen" value="ja" />
                </ActieFormulier>
              </details>
            )}
          </section>
        );
      })}

      {beheer && (
        <>
          <h2>Toevoegen</h2>
          <details>
            <summary>Vestiging toevoegen</summary>
            <ActieFormulier actie={maakEenheidActie} knop="Vestiging toevoegen">
              <input type="hidden" name="bedrijfId" value={id} />
              <input type="hidden" name="soort" value="vestiging" />
              <Velden />
            </ActieFormulier>
          </details>
          <details>
            <summary>Afdeling toevoegen</summary>
            <ActieFormulier actie={maakEenheidActie} knop="Afdeling toevoegen">
              <input type="hidden" name="bedrijfId" value={id} />
              <input type="hidden" name="soort" value="afdeling" />
              <Velden />
              <Bovenliggende eenheden={p.eenheden} />
            </ActieFormulier>
          </details>
        </>
      )}

      {opgeheven.length > 0 && (
        <>
          <h2>Opgeheven</h2>
          <table className="tabel">
            <thead><tr><th>Naam</th><th>Soort</th><th>Opgeheven op</th>{beheer && <th></th>}</tr></thead>
            <tbody>
              {opgeheven.map((e) => (
                <tr key={e.id}>
                  <td>{eenheidPad(e.id, p.eenheden)}</td>
                  <td>{EENHEID_NAMEN[e.soort as EenheidSoort]}</td>
                  <td>{e.opgehevenOp!.toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" })}</td>
                  {beheer && (
                    <td>
                      <ActieFormulier actie={hefEenheidOpActie} knop="Heropenen" className="formulier-rij">
                        <input type="hidden" name="bedrijfId" value={id} />
                        <input type="hidden" name="eenheidId" value={e.id} />
                        <input type="hidden" name="opheffen" value="nee" />
                      </ActieFormulier>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
