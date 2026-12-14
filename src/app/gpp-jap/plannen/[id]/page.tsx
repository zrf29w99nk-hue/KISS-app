import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { actieKeuzes, lijstActies, magActiesBeheren } from "@/kern/acties";
import { haalPlan, lijstPlannen } from "@/kern/plannen";
import { GPP_HULPTEKST, MAX_INLEIDING, MAX_TITEL, MAX_VERMELDING, PLAN_SOORT_NAMEN, vandaagInBelgie, type PlanSoort } from "@/kern/actie-regels";
import {
  bestaandeActieInPlanActie, nieuweActieInPlanActie, planningBijwerkenActie, stelPlanVastActie, wijzigPlanActie,
} from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { ActiesTabel, ActiesTabs, ActieVelden, datum, PersoonKeuze, PlanStatusLabel } from "@/components/Acties";

export default async function PlanDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "acties.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot GPP en JAP." />;
  const p = await haalPlan(ctx, id);
  if (!p) notFound();
  const beheer = magActiesBeheren(ctx);
  const [keuzes, lopend, gpps] = beheer
    ? await Promise.all([actieKeuzes(ctx), lijstActies(ctx, { status: "lopend", limiet: 1000 }), lijstPlannen(ctx).then((l) => l.filter((x) => x.soort === "gpp"))])
    : [null, [], []];
  const nietInPlan = lopend.filter((a) => !p.acties.some((x) => x.id === a.id));
  const teBewerken = p.acties.filter((a) => a.status === "open" || a.status === "in_uitvoering");
  const b = ctx.bedrijf.id;
  const laatste = p.vaststellingen[0];

  return (
    <>
      <ActiesTabs actief="plannen" />
      <p className="geen-print"><Link href="/gpp-jap/plannen">← GPP en JAP</Link></p>
      <h1>{p.naam}{p.titel !== p.naam && <> · {p.titel}</>}</h1>
      <p>{PLAN_SOORT_NAMEN[p.soort as PlanSoort]} van {ctx.bedrijf.naam}
        {p.gpp && <> · hoort bij <Link href={`/gpp-jap/plannen/${p.gpp.id}`}>{p.gpp.naam}</Link></>}
        {p.japs.length > 0 && <> · jaaractieplannen: {p.japs.map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link href={`/gpp-jap/plannen/${j.id}`}>{j.naam}</Link></span>)}</>}
      </p>

      {p.status === "concept" && (
        <div className="melding melding-concept">
          <p><strong>Concept – niet bevestigd.</strong> Dit plan is nog niet vastgesteld. Gebruik het niet als bevestigd plan.</p>
        </div>
      )}
      {p.status === "gewijzigd" && (
        <div className="melding melding-concept">
          <p><strong>Gewijzigd na vaststelling – niet bevestigd.</strong> Versie {laatste.versie} werd vastgesteld op {datum(laatste.vastgesteldOp)}.
            Sindsdien veranderde het plan; de wijzigingen zijn nog niet bevestigd.</p>
          {p.verschil && (
            <ul>
              {p.verschil.planGewijzigd && <li>Titel, periode of inleiding van het plan gewijzigd.</li>}
              {p.verschil.toegevoegd.map((a) => <li key={`t${a.id}`}>Toegevoegd: {a.nummer} · {a.titel}</li>)}
              {p.verschil.weggehaald.map((a) => <li key={`w${a.id}`}>Weggehaald: {a.nummer} · {a.titel}</li>)}
              {p.verschil.gewijzigd.map((g) => <li key={`g${g.actie.id}`}>Gewijzigd: {g.actie.nummer} · {g.actie.titel} ({g.velden.join(", ")})</li>)}
            </ul>
          )}
        </div>
      )}
      <p><PlanStatusLabel status={p.status} />
        {laatste && <span className="uitleg"> · laatste vaststelling: versie {laatste.versie} op {datum(laatste.vastgesteldOp)}{laatste.vermelding ? ` (${laatste.vermelding})` : ""}</span>}</p>

      {p.inleiding && (<><h2>Inleiding</h2><p className="vrije-tekst">{p.inleiding}</p></>)}

      <h2>Acties ({p.acties.length})</h2>
      <p className="uitleg">Actuele gegevens van de acties. Wijzigen kan hier, in de actielijst of op de actie zelf: het is telkens dezelfde actie.</p>
      {p.acties.length === 0 ? <p className="melding">Nog geen acties in dit plan.</p> : <ActiesTabel acties={p.acties} />}

      {beheer && keuzes && (
        <>
          {teBewerken.length > 0 && (
            <section className="vak geen-print">
              <h2>Snel bijwerken</h2>
              <p className="uitleg">Verantwoordelijke, deadline en voortgang van de lopende acties. Voor andere gegevens open je de actie.</p>
              {teBewerken.map((a) => (
                <div key={a.id}>
                  <p><Link href={`/gpp-jap/acties/${a.id}`}>{a.nummer}</Link> · {a.titel}</p>
                  <ActieFormulier actie={planningBijwerkenActie} knop="Bewaren" className="planregel" behoudInvoer>
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="actieId" value={a.id} />
                    <PersoonKeuze personen={keuzes.personen} waarde={a.verantwoordelijkeId} />
                    <label>Deadline<input type="date" name="deadline" defaultValue={a.deadline ?? ""} /></label>
                    <label>Voortgang (%)<input type="number" name="voortgang" min={0} max={99} step={5} defaultValue={a.voortgang} /></label>
                  </ActieFormulier>
                </div>
              ))}
            </section>
          )}

          <section className="vak vak-invoer geen-print">
            <h2>Actie toevoegen aan dit plan</h2>
            {nietInPlan.length > 0 && (
              <ActieFormulier actie={bestaandeActieInPlanActie} knop="Bestaande actie opnemen" className="formulier-rij">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="planId" value={p.id} />
                <select name="actieId" aria-label="Bestaande actie">
                  {nietInPlan.map((a) => <option key={a.id} value={a.id}>{a.nummer} · {a.titel}{a.plannen ? ` (${a.plannen})` : ""}</option>)}
                </select>
              </ActieFormulier>
            )}
            <details>
              <summary>Nieuwe actie in dit plan</summary>
              <ActieFormulier actie={nieuweActieInPlanActie} knop="Actie aanmaken">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="planId" value={p.id} />
                <ActieVelden keuzes={keuzes} />
              </ActieFormulier>
            </details>
          </section>

          <section className="vak geen-print">
            <h2>Plan vaststellen</h2>
            <p className="uitleg">
              Leg vast dat dit plan bevestigd werd, bv. na advies van het overlegorgaan. KIS bewaart dan een vaste momentopname van het plan en
              zijn acties. Welk advies of welke goedkeuring nodig is, beslist de preventieadviseur (te valideren); KIS registreert enkel de datum en je vermelding.
            </p>
            <ActieFormulier actie={stelPlanVastActie} knop={laatste ? `Opnieuw vaststellen (versie ${laatste.versie + 1})` : "Vaststellen"}>
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="planId" value={p.id} />
              <label>Datum van vaststelling<input type="date" name="vastgesteldOp" required max={vandaagInBelgie()} defaultValue={vandaagInBelgie()} /></label>
              <label>Vermelding (optioneel)<input name="vermelding" maxLength={MAX_VERMELDING} placeholder="Bv. na advies comité PBW van 12/01" /></label>
            </ActieFormulier>
          </section>

          <details className="vak geen-print">
            <summary>Plan wijzigen</summary>
            <ActieFormulier actie={wijzigPlanActie} knop="Bewaren" behoudInvoer>
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="planId" value={p.id} />
              {p.soort === "gpp" ? (
                <>
                  <p className="uitleg">{GPP_HULPTEKST}</p>
                  <label>Van jaar<input type="number" name="beginjaar" required min={2000} max={2100} defaultValue={p.beginjaar} /></label>
                  <label>Tot en met jaar<input type="number" name="eindjaar" required min={2000} max={2100} defaultValue={p.eindjaar} /></label>
                </>
              ) : (
                <>
                  <label>Jaar<input type="number" name="beginjaar" required min={2000} max={2100} defaultValue={p.beginjaar} /></label>
                  <label>Bij GPP
                    <select name="gppId" defaultValue={p.gppId ?? ""}>
                      <option value="">Geen</option>
                      {gpps.map((g) => <option key={g.id} value={g.id}>{g.naam}</option>)}
                    </select>
                  </label>
                </>
              )}
              <label>Titel<input name="titel" maxLength={MAX_TITEL} defaultValue={p.titel} /></label>
              <label>Inleiding<textarea name="inleiding" rows={4} maxLength={MAX_INLEIDING} defaultValue={p.inleiding ?? ""} /></label>
            </ActieFormulier>
          </details>
        </>
      )}

      <h2>Vaststellingen</h2>
      {p.vaststellingen.length === 0 ? <p className="uitleg">Nog niet vastgesteld.</p> : (
        <table className="tabel">
          <thead><tr><th>Versie</th><th>Vastgesteld op</th><th>Vermelding</th><th>Geregistreerd</th></tr></thead>
          <tbody>
            {p.vaststellingen.map((v) => (
              <tr key={v.versie}>
                <td><Link href={`/gpp-jap/plannen/${p.id}/versie/${v.versie}`}>Versie {v.versie}</Link></td>
                <td>{datum(v.vastgesteldOp)}</td>
                <td>{v.vermelding}</td>
                <td>{tijd(v.geregistreerdOp)} door {v.door}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
