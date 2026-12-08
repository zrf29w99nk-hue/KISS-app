import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { logboekInstellingen, MAX_ARCHIEFTERMIJN, MIN_ARCHIEFTERMIJN, STANDAARD_ARCHIEFTERMIJN } from "@/kern/logboek-verwerking";
import { bewaarArchieftermijn } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";

/** Hoofdstukinstellingen van het logboek (stap 4): voorlopig enkel de archieftermijn. */
export default async function LogboekInstellingen() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "logboek.instellingen")) {
    return <GeenToegangMelding tekst="Enkel een preventiemedewerker, bedrijfsadmin of gemachtigde consultant kan de instellingen van het logboek wijzigen." />;
  }
  const inst = await logboekInstellingen(ctx);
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
        <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
        <label>Archiveren na zoveel dagen zonder activiteit
          <input name="dagen" type="number" required min={MIN_ARCHIEFTERMIJN} max={MAX_ARCHIEFTERMIJN} defaultValue={inst.archiefNaDagen} />
        </label>
      </ActieFormulier>
      <p className="uitleg">
        Een kortere termijn geldt meteen: items die al langer stil liggen, gaan bij de volgende controle naar het archief.
        Categoriebeheer volgt in een volgende stap.
      </p>
    </>
  );
}
