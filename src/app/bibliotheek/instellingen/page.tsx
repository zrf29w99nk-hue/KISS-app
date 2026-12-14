import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { soortenVan } from "@/kern/document-soorten";
import { MAX_SOORTEN, SOORT_SJABLOON } from "@/kern/document-regels";
import { hernoemSoortActie, verplaatsSoortActie, voegSoortToeActie, zetSoortActiefActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";

/** Instellingen van de bibliotheek: de lijst met documentsoorten op maat van het bedrijf (stap 6 nazorg). */
export default async function BibliotheekInstellingen() {
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "bibliotheek"))) return <GeenToegangMelding tekst={`De bibliotheek zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx.rol, "bibliotheek.instellingen")) {
    return <GeenToegangMelding tekst="Enkel een bedrijfsadmin of gemachtigde consultant kan de instellingen van de bibliotheek wijzigen." />;
  }
  const soorten = await soortenVan(ctx);
  const b = ctx.bedrijf.id;
  return (
    <>
      <p><Link href="/bibliotheek">← Bibliotheek</Link></p>
      <h1>Instellingen bibliotheek</h1>
      <p className="uitleg">Voor {ctx.bedrijf.naam}.</p>

      <h2>Documentsoorten</h2>
      <p className="uitleg">
        De keuzelijst &quot;Soort&quot; bij documenten. KIS geeft een basislijst mee; pas ze aan op maat van het bedrijf. Een soort
        verwijderen kan niet; schakel ze uit. Een uitgeschakelde soort is niet meer te kiezen, maar documenten die ze al hebben,
        behouden ze. Een nieuwe naam geldt ook voor bestaande documenten (het activiteitenlog bewaart de vorige naam). De soort voor
        blanco sjablonen blijft altijd actief. Maximaal {MAX_SOORTEN} actieve soorten.
      </p>
      <table className="tabel">
        <thead><tr><th>Naam</th><th>Soort</th><th>Status</th><th>Volgorde</th><th></th></tr></thead>
        <tbody>
          {soorten.map((s, i) => (
            <tr key={s.code}>
              <td>
                <ActieFormulier actie={hernoemSoortActie} knop="Naam bewaren" className="formulier-rij">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="code" value={s.code} />
                  <input name="naam" defaultValue={s.naam} required maxLength={60} aria-label={`Naam van ${s.naam}`} />
                </ActieFormulier>
              </td>
              <td>{s.standaard ? "Basislijst" : "Eigen"}</td>
              <td>{s.actief ? "Actief" : <span className="badge badge-archief">Uitgeschakeld</span>}</td>
              <td className="nowrap">
                {i > 0 && (
                  <ActieFormulier actie={verplaatsSoortActie} knop="↑" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="code" value={s.code} />
                    <input type="hidden" name="richting" value="op" />
                  </ActieFormulier>
                )}
                {i < soorten.length - 1 && (
                  <ActieFormulier actie={verplaatsSoortActie} knop="↓" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="code" value={s.code} />
                    <input type="hidden" name="richting" value="neer" />
                  </ActieFormulier>
                )}
              </td>
              <td>
                {s.code === SOORT_SJABLOON ? <span className="uitleg">Altijd actief</span> : (
                  <ActieFormulier actie={zetSoortActiefActie} knop={s.actief ? "Uitschakelen" : "Inschakelen"} className="formulier-rij" gevaar={s.actief}>
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="code" value={s.code} />
                    <input type="hidden" name="actief" value={s.actief ? "nee" : "ja"} />
                  </ActieFormulier>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Soort toevoegen</h3>
      <ActieFormulier actie={voegSoortToeActie} knop="Toevoegen" className="formulier-rij">
        <input type="hidden" name="bedrijfId" value={b} />
        <input name="naam" required maxLength={60} placeholder="Bv. Brandvergunning" aria-label="Naam van de nieuwe soort" />
      </ActieFormulier>
    </>
  );
}
