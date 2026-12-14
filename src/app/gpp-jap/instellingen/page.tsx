import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { domeinenVan } from "@/kern/actie-domeinen";
import { hernoemDomeinActie, voegDomeinToeActie, zetDomeinActiefActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";

/** Instellingen van acties (enkel admin): domeinen. */
export default async function ActieInstellingen() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "acties.instellingen")) return <GeenToegangMelding tekst="Enkel een admin beheert de instellingen van de acties." />;
  const domeinen = await domeinenVan(ctx);
  const b = ctx.bedrijf.id;
  return (
    <>
      <p><Link href="/gpp-jap">← Acties</Link></p>
      <h1>Instellingen acties</h1>
      <h2>Domeinen</h2>
      <p className="uitleg">
        Het domein helpt om acties te groeperen. KIS geeft een basislijst mee als voorstel (geen wettelijke opsomming). Een domein wordt nooit
        verwijderd: uitgeschakeld is het niet meer te kiezen, bestaande acties behouden het.
      </p>
      <table className="tabel">
        <thead><tr><th>Naam</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {domeinen.map((d) => (
            <tr key={d.code}>
              <td>
                <ActieFormulier actie={hernoemDomeinActie} knop="Naam bewaren" className="formulier-rij" behoudInvoer>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="code" value={d.code} />
                  <input name="naam" defaultValue={d.naam} maxLength={60} aria-label="Naam" />
                </ActieFormulier>
              </td>
              <td>{d.actief ? "Actief" : "Uitgeschakeld"}{d.standaard && <span className="uitleg"> · basislijst</span>}</td>
              <td>
                <ActieFormulier actie={zetDomeinActiefActie} knop={d.actief ? "Uitschakelen" : "Inschakelen"} className="formulier-rij">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="code" value={d.code} />
                  <input type="hidden" name="actief" value={d.actief ? "nee" : "ja"} />
                </ActieFormulier>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ActieFormulier actie={voegDomeinToeActie} knop="Domein toevoegen" className="formulier-rij">
        <input type="hidden" name="bedrijfId" value={b} />
        <input name="naam" maxLength={60} required placeholder="Nieuw domein" aria-label="Nieuw domein" />
      </ActieFormulier>
    </>
  );
}
