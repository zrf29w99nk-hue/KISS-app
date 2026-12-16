import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { eenheidPad, haalPersoon, koppelbareAccounts, leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { EENHEID_NAMEN, isActieveToewijzing, ROL_GROEPEN, rolNaam, TOEKENBARE_ROLLEN, vandaag, type EenheidSoort } from "@/kern/profiel-regels";
import { beeindigRolActie, kenRolToeActie, wijzigPersoonActie, zetPersoonActiefActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { datumNl, ProfielTabs } from "@/components/Profiel";
import { PersoonVelden } from "../velden";
import { actiesVanPersoon, magActiesLezen } from "@/kern/acties";
import { ActiesTabel } from "@/components/Acties";

/** Eén persoon: gegevens, lopende rollen en historiek van rollen. */
export default async function PersoonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const x = await haalPersoon(ctx, id);
  if (!x) notFound();
  const beheer = magProfielWijzigen(ctx);
  const [p, accounts] = await Promise.all([leesProfiel(ctx), beheer ? koppelbareAccounts(ctx) : Promise.resolve([])]);
  const actief = !x.inactiefOp;
  const b = ctx.bedrijf.id;
  const anderGekoppeld = new Set(p.personen.filter((q) => q.id !== x.id && !q.inactiefOp).map((q) => q.gebruikerId).filter(Boolean));
  const lopend = x.toewijzingen.filter((t) => t.tot === null || t.tot >= vandaag());
  const afgelopen = x.toewijzingen.filter((t) => !lopend.includes(t));
  const eenheden = p.eenheden.filter((e) => !e.opgehevenOp);
  const leidinggevende = x.rapporteertAanId ? p.personen.find((q) => q.id === x.rapporteertAanId) : undefined;
  const medewerkers = p.personen.filter((q) => q.rapporteertAanId === x.id && !q.inactiefOp);
  const acties = await actiesVanPersoon(ctx, x.id);
  const voor = (eid: string | null) => (eid ? eenheidPad(eid, p.eenheden) : "Heel het bedrijf");

  return (
    <>
      <ProfielTabs actief="personen" />
      <p><Link href="/bedrijfsprofiel/personen">← Personen</Link></p>
      <h1>{x.voornaam} {x.achternaam} {!actief && <span className="badge badge-archief">Niet meer actief</span>}</h1>
      <dl className="kenmerken">
        <dt>Functie</dt><dd>{x.functie || <span className="uitleg">Niet ingevuld</span>}</dd>
        <dt>Rapporteert aan</dt><dd>{leidinggevende
          ? <Link href={`/bedrijfsprofiel/personen/${leidinggevende.id}`}>{leidinggevende.voornaam} {leidinggevende.achternaam}</Link>
          : <span className="uitleg">Niemand</span>}</dd>
        {medewerkers.length > 0 && <><dt>Rapporteren aan {x.voornaam}</dt><dd>{medewerkers.map((m, i) => (
          <span key={m.id}>{i > 0 && ", "}<Link href={`/bedrijfsprofiel/personen/${m.id}`}>{m.voornaam} {m.achternaam}</Link></span>
        ))}</dd></>}
        <dt>E-mail</dt><dd>{x.email || <span className="uitleg">Niet ingevuld</span>}</dd>
        <dt>Telefoon</dt><dd>{x.telefoon || <span className="uitleg">Niet ingevuld</span>}</dd>
        <dt>KIS-account</dt><dd>{x.account ? `${x.account.naam} (${x.account.email})` : <span className="uitleg">Geen</span>}</dd>
      </dl>

      {magActiesLezen(ctx) && (
        <>
          <h2>Acties waarvoor {x.voornaam} verantwoordelijk is</h2>
          {acties.length === 0 ? <p className="uitleg">Geen acties.</p> : <ActiesTabel acties={acties} metVerantwoordelijke={false} />}
        </>
      )}
      <h2>Lopende rollen</h2>
      {lopend.length === 0 ? <p className="uitleg">Geen lopende rollen.</p> : (
        <table className="tabel">
          <thead><tr><th>Rol</th><th>Voor</th><th>Van</th><th>Tot</th>{beheer && <th></th>}</tr></thead>
          <tbody>
            {lopend.map((t) => (
              <tr key={t.id}>
                <td>{rolNaam(t.rol, t.omschrijving)}{!isActieveToewijzing(t) && <> <span className="badge">Start later</span></>}</td>
                <td>{voor(t.eenheidId)}</td>
                <td>{datumNl(t.van)}</td>
                <td>{datumNl(t.tot) || <span className="uitleg">Lopend</span>}</td>
                {beheer && (
                  <td>{t.tot === null && (
                    <ActieFormulier actie={beeindigRolActie} knop="Beëindigen" className="formulier-rij" gevaar>
                      <input type="hidden" name="bedrijfId" value={b} />
                      <input type="hidden" name="toewijzingId" value={t.id} />
                      <input type="date" name="tot" defaultValue={vandaag()} min={t.van} aria-label="Einddatum" />
                    </ActieFormulier>
                  )}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {beheer && actief && (
        <details>
          <summary>Rol toekennen</summary>
          <ActieFormulier actie={kenRolToeActie} knop="Toekennen">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="persoonId" value={x.id} />
            <label>Rol
              <select name="rol" required defaultValue="">
                <option value="" disabled>Kies een rol</option>
                {ROL_GROEPEN.map((g) => (
                  <optgroup key={g.code} label={g.naam}>
                    {TOEKENBARE_ROLLEN.filter((r) => r.groep === g.code).map((r) => <option key={r.code} value={r.code}>{r.naam}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>Omschrijving (verplicht bij &quot;Andere rol&quot;, anders optioneel)<input name="omschrijving" maxLength={200} /></label>
            <label>Voor (optioneel)
              <select name="eenheidId" defaultValue="">
                <option value="">Heel het bedrijf</option>
                {eenheden.map((e) => <option key={e.id} value={e.id}>{eenheidPad(e.id, p.eenheden)} ({EENHEID_NAMEN[e.soort as EenheidSoort]})</option>)}
              </select>
            </label>
            <label>Vanaf<input type="date" name="van" defaultValue={vandaag()} /></label>
            <p className="uitleg">KIS controleert niet of iemand de wettelijke voorwaarden (bv. opleiding) voor een rol vervult.</p>
          </ActieFormulier>
        </details>
      )}

      {afgelopen.length > 0 && (
        <>
          <h2>Vroegere rollen</h2>
          <table className="tabel">
            <thead><tr><th>Rol</th><th>Voor</th><th>Van</th><th>Tot</th></tr></thead>
            <tbody>
              {afgelopen.map((t) => (
                <tr key={t.id}><td>{rolNaam(t.rol, t.omschrijving)}</td><td>{voor(t.eenheidId)}</td><td>{datumNl(t.van)}</td><td>{datumNl(t.tot)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {beheer && (
        <>
          {actief && (
            <details>
              <summary>Gegevens wijzigen</summary>
              <ActieFormulier actie={wijzigPersoonActie} knop="Bewaren">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="persoonId" value={x.id} />
                <PersoonVelden persoon={x} accounts={accounts.filter((a) => !anderGekoppeld.has(a.id))}
                  leidinggevenden={p.personen.filter((q) => q.id !== x.id && !q.inactiefOp)} />
              </ActieFormulier>
            </details>
          )}
          <h2>{actief ? "Niet meer actief" : "Opnieuw actief"}</h2>
          <p className="uitleg">
            {actief
              ? "Bv. bij uitdiensttreding. Beëindig eerst de lopende rollen. De persoon en de historiek blijven bewaard."
              : "De persoon wordt opnieuw actief. Rollen moet je opnieuw toekennen."}
          </p>
          <ActieFormulier actie={zetPersoonActiefActie} knop={actief ? "Niet meer actief zetten" : "Opnieuw actief zetten"} className="formulier-rij" gevaar={actief}>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="persoonId" value={x.id} />
            <input type="hidden" name="actief" value={actief ? "nee" : "ja"} />
          </ActieFormulier>
        </>
      )}
    </>
  );
}
