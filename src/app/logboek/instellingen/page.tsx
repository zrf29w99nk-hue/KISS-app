import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { logboekInstellingen, MAX_ARCHIEFTERMIJN, MIN_ARCHIEFTERMIJN, STANDAARD_ARCHIEFTERMIJN } from "@/kern/logboek-verwerking";
import { categorieenVan } from "@/kern/logboek-categorieen";
import { MAX_CATEGORIEEN } from "@/kern/profiel-regels";
import {
  bewaarArchieftermijn, hernoemCategorieActie, verplaatsCategorieActie, voegCategorieToeActie, zetCategorieActiefActie,
} from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";

/** Hoofdstukinstellingen van het logboek: archieftermijn (stap 4) en categorielijst (stap 5). */
export default async function LogboekInstellingen() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "logboek.instellingen")) {
    return <GeenToegangMelding tekst="Enkel een preventiemedewerker, bedrijfsadmin of gemachtigde consultant kan de instellingen van het logboek wijzigen." />;
  }
  const [inst, categorieen] = await Promise.all([logboekInstellingen(ctx), categorieenVan(ctx)]);
  const b = ctx.bedrijf.id;
  // BESLIST door Rob (8/12/2026): categorieën beheert enkel de bedrijfsadmin of gemachtigde consultant.
  const beheerCategorieen = heeftRecht(ctx.rol, "logboek.categorieen");
  return (
    <>
      <p><Link href="/logboek">← Logboek</Link></p>
      <h1>Instellingen logboek</h1>
      <p className="uitleg">Voor {ctx.bedrijf.naam}.</p>
      <h2>Automatisch archiveren</h2>
      <p className="uitleg">
        Items zonder activiteit gedurende deze termijn gaan automatisch naar het archief. Activiteit = een inhoudelijke wijziging,
        een bijlage, een statuswijziging, een nieuwe koppeling of herstel uit het archief. Bekijken telt niet. Archiveren verandert
        de verwerkingsstatus niet en verbergt de achterstand niet in de jaarcijfers. Standaard: {STANDAARD_ARCHIEFTERMIJN} dagen.
      </p>
      <ActieFormulier actie={bewaarArchieftermijn} knop="Bewaren">
        <input type="hidden" name="bedrijfId" value={b} />
        <label>Archiveren na zoveel dagen zonder activiteit
          <input name="dagen" type="number" required min={MIN_ARCHIEFTERMIJN} max={MAX_ARCHIEFTERMIJN} defaultValue={inst.archiefNaDagen} />
        </label>
      </ActieFormulier>
      <p className="uitleg">
        Een kortere termijn geldt meteen: items die al langer stil liggen, gaan bij de volgende controle naar het archief.
      </p>

      <h2>Categorieën</h2>
      <p className="uitleg">
        De keuzelijst bij de snelle invoer en in het logboek. Een categorie verwijderen kan niet; schakel ze uit. Een uitgeschakelde
        categorie is niet meer te kiezen, maar items die ze al hebben, behouden ze en blijven filterbaar. Een nieuwe naam geldt ook
        voor oudere items (het activiteitenlog bewaart de vorige naam). Maximaal {MAX_CATEGORIEEN} actieve categorieën.
      </p>
      {!beheerCategorieen ? (
        <>
          <ul>
            {categorieen.map((c) => <li key={c.code}>{c.naam}{!c.actief && <> <span className="badge badge-archief">Uitgeschakeld</span></>}</li>)}
          </ul>
          <p className="uitleg">Enkel een bedrijfsadmin of gemachtigde consultant kan de categorieën wijzigen.</p>
        </>
      ) : (<>
      <table className="tabel">
        <thead><tr><th>Naam</th><th>Soort</th><th>Status</th><th>Volgorde</th><th></th></tr></thead>
        <tbody>
          {categorieen.map((c, i) => (
            <tr key={c.code}>
              <td>
                <ActieFormulier actie={hernoemCategorieActie} knop="Naam bewaren" className="formulier-rij">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="code" value={c.code} />
                  <input name="naam" defaultValue={c.naam} required maxLength={40} aria-label={`Naam van ${c.naam}`} />
                </ActieFormulier>
              </td>
              <td>{c.standaard ? "Standaard" : "Eigen"}</td>
              <td>{c.actief ? "Actief" : <span className="badge badge-archief">Uitgeschakeld</span>}</td>
              <td className="nowrap">
                {i > 0 && (
                  <ActieFormulier actie={verplaatsCategorieActie} knop="↑" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="code" value={c.code} />
                    <input type="hidden" name="richting" value="op" />
                  </ActieFormulier>
                )}
                {i < categorieen.length - 1 && (
                  <ActieFormulier actie={verplaatsCategorieActie} knop="↓" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="code" value={c.code} />
                    <input type="hidden" name="richting" value="neer" />
                  </ActieFormulier>
                )}
              </td>
              <td>
                <ActieFormulier actie={zetCategorieActiefActie} knop={c.actief ? "Uitschakelen" : "Inschakelen"} className="formulier-rij" gevaar={c.actief}>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="code" value={c.code} />
                  <input type="hidden" name="actief" value={c.actief ? "nee" : "ja"} />
                </ActieFormulier>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Categorie toevoegen</h3>
      <ActieFormulier actie={voegCategorieToeActie} knop="Toevoegen" className="formulier-rij">
        <input type="hidden" name="bedrijfId" value={b} />
        <input name="naam" required maxLength={40} placeholder="Bv. Milieu" aria-label="Naam van de nieuwe categorie" />
      </ActieFormulier>
      </>)}
    </>
  );
}
