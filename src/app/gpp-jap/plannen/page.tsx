import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { magActiesBeheren } from "@/kern/acties";
import { lijstPlannen } from "@/kern/plannen";
import { GPP_HULPTEKST, MAX_INLEIDING, MAX_TITEL, PLAN_SOORT_NAMEN } from "@/kern/actie-regels";
import { nieuwPlanActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ActiesTabs, datum, PlanStatusLabel } from "@/components/Acties";

/** GPP en JAP (stap 8): plannen die naar de acties verwijzen. */
export default async function Plannen() {
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "gpp-jap"))) return <GeenToegangMelding tekst={`Acties, GPP en JAP zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx, "acties.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot GPP en JAP." />;
  const plannen = await lijstPlannen(ctx);
  const gpps = plannen.filter((p) => p.soort === "gpp");
  const actieveGpps = gpps.filter((g) => !g.vervangenDoor);
  const jaar = new Date().getFullYear();

  return (
    <>
      <h1>Acties, GPP en JAP</h1>
      <ActiesTabs actief="plannen" />
      <p className="uitleg">
        Een plan verwijst naar acties; het kopieert ze niet. Een plan zonder vaststelling is een concept en wordt overal getoond als
        &quot;Concept – niet bevestigd&quot;. KIS legt geen wettelijke inhoud, termijnen of adviesprocedure op: die blijven te valideren door de preventieadviseur.
      </p>

      {plannen.length === 0 ? <p className="melding">Nog geen plannen.</p> : (
        <table className="tabel">
          <thead><tr><th>Plan</th><th>Titel</th><th>Status</th><th>Acties</th><th>Lopend</th></tr></thead>
          <tbody>
            {plannen.map((p) => (
              <tr key={p.id}>
                <td className="nowrap"><Link href={`/gpp-jap/plannen/${p.id}`}>{p.naam}</Link></td>
                <td>{p.titel}</td>
                <td>
                  {p.vervangenDoor ? <span className="status status-geschrapt">Vervangen (geactualiseerd)</span> : <PlanStatusLabel status={p.status} />}
                  {p.vastgesteldOp && <span className="uitleg"> · versie {p.versie} van {datum(p.vastgesteldOp)}</span>}
                </td>
                <td>{p.aantal}</td>
                <td>{p.lopend}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {magActiesBeheren(ctx) && (
        <div className="raster">
          <section className="vak vak-invoer">
            <h2>Nieuw {PLAN_SOORT_NAMEN.gpp.toLowerCase()} (GPP)</h2>
            <p className="uitleg">{GPP_HULPTEKST}</p>
            {actieveGpps.length > 0 && <p className="uitleg">Heb je al een GPP? Actualiseer dat dan op de pagina van het GPP, zodat de lopende acties mee kunnen overgaan.</p>}
            <ActieFormulier actie={nieuwPlanActie} knop="GPP aanmaken">
              <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
              <input type="hidden" name="soort" value="gpp" />
              <label>Beginjaar (het GPP loopt 5 jaar, tot en met beginjaar + 4)<input type="number" name="beginjaar" required min={2000} max={2100} defaultValue={jaar} /></label>
              <label>Titel (optioneel)<input name="titel" maxLength={MAX_TITEL} placeholder="Standaard: GPP van–tot" /></label>
              <label>Inleiding: doelstellingen en prioriteiten (optioneel)<textarea name="inleiding" rows={3} maxLength={MAX_INLEIDING} /></label>
            </ActieFormulier>
          </section>
          <section className="vak vak-invoer">
            <h2>Nieuw {PLAN_SOORT_NAMEN.jap.toLowerCase()} (JAP)</h2>
            <p className="uitleg">Eén JAP per jaar, optioneel bij een GPP waarvan de periode dat jaar omvat. Na het aanmaken kan je de niet-uitgevoerde acties van het vorige JAP overnemen.</p>
            <ActieFormulier actie={nieuwPlanActie} knop="JAP aanmaken">
              <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
              <input type="hidden" name="soort" value="jap" />
              <label>Jaar<input type="number" name="beginjaar" required min={2000} max={2100} defaultValue={jaar} /></label>
              <label>Bij GPP
                <select name="gppId" defaultValue={actieveGpps.find((g) => g.beginjaar <= jaar && jaar <= g.eindjaar)?.id ?? ""}>
                  <option value="">Geen</option>
                  {actieveGpps.map((g) => <option key={g.id} value={g.id}>{g.naam}</option>)}
                </select>
              </label>
              <label>Titel (optioneel)<input name="titel" maxLength={MAX_TITEL} placeholder="Standaard: JAP jaar" /></label>
              <label>Inleiding (optioneel)<textarea name="inleiding" rows={3} maxLength={MAX_INLEIDING} /></label>
            </ActieFormulier>
          </section>
        </div>
      )}
    </>
  );
}
