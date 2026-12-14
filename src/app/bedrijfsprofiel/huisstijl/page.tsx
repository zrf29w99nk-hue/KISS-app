import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { leesHuisstijl } from "@/kern/profiel-deel2";
import { LOGO_MAX_GROOTTE } from "@/kern/profiel-regels";
import { bewaarHuisstijlKleurActie, bewaarLogoActie, verwijderLogoActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ProfielTabs } from "@/components/Profiel";

/**
 * Logo en huisstijlkleur. BESLIST door Rob (2026-12-14): centrale KIS-sjablonen
 * voor alle klanten, enkel kleur en logo per klant (sjablonen volgen in stap 12).
 */
export default async function Huisstijl() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const h = await leesHuisstijl(ctx);
  const beheer = magProfielWijzigen(ctx);
  const b = ctx.bedrijf.id;

  return (
    <>
      <h1>Logo en huisstijl</h1>
      <ProfielTabs actief="huisstijl" />
      <p className="uitleg">
        Het logo verschijnt bovenaan naast de bedrijfsnaam. Logo en kleur worden later gebruikt in de KIS-sjablonen en
        documentexports (stap 12 en 14).
      </p>

      <h2>Logo</h2>
      {h.logo ? (
        <p>
          {/* eslint-disable-next-line @next/next/no-img-element -- beveiligd bestand via KIS, geen publieke afbeelding */}
          <img src={`/bestanden/${h.logo.id}?weergave=tonen`} alt={`Logo van ${ctx.bedrijf.naam}`} className="logo-voorbeeld" />
          <br /><span className="uitleg">{h.logo.naam}</span>
        </p>
      ) : <p className="uitleg">Nog geen logo.</p>}
      {beheer && (
        <>
          <ActieFormulier actie={bewaarLogoActie} knop={h.logo ? "Logo vervangen" : "Logo opladen"}>
            <input type="hidden" name="bedrijfId" value={b} />
            <label>Bestand
              <input type="file" name="bestand" required accept=".png,.jpg,.jpeg" />
              <span className="uitleg">PNG of JPG, tot {LOGO_MAX_GROOTTE / 1024 / 1024} MB. Geen SVG: zo&apos;n bestand kan code bevatten.
                Een vervangen logo blijft bewaard in de historiek.</span>
            </label>
          </ActieFormulier>
          {h.logo && (
            <ActieFormulier actie={verwijderLogoActie} knop="Logo weghalen" className="formulier-rij" gevaar>
              <input type="hidden" name="bedrijfId" value={b} />
            </ActieFormulier>
          )}
        </>
      )}

      <h2>Huisstijlkleur</h2>
      <p>
        {h.kleur ? <><span className="kleurstaal" style={{ background: h.kleur }} />{h.kleur}</> : <span className="uitleg">Niet ingevuld (KIS-standaard).</span>}
      </p>
      {beheer && (
        <ActieFormulier actie={bewaarHuisstijlKleurActie} knop="Kleur bewaren" behoudInvoer>
          <input type="hidden" name="bedrijfId" value={b} />
          <label>Kleur<input type="color" name="kleur" defaultValue={h.kleur ?? "#1f4e79"} /></label>
          <label className="vinkje"><input type="checkbox" name="geenKleur" value="ja" /> Geen eigen kleur (KIS-standaard)</label>
        </ActieFormulier>
      )}
    </>
  );
}
