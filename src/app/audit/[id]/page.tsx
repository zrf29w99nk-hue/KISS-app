import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { auditKeuzes, haalAudit, type AuditDetail } from "@/kern/audit";
import {
  HERKOMST_NAMEN, MAX_AFSLUIT_VERMELDING, MAX_AUDIT_TITEL, MAX_AUDITOREN, MAX_HEROPEN_REDEN, MAX_OMVANG, MAX_VASTSTELLING, BOEK_CODES, boekNaam,
} from "@/kern/audit-regels";
import { vandaagInBelgie } from "@/kern/actie-regels";
import {
  auditActiesInPlanActie, beoordeelActie, bevestigVorigeActie, heropenAuditActie, openAuditActie, sluitAuditAfActie, vrijeVaststellingActie,
  wijzigAuditActie,
} from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { ActieStatusLabel, ActiesTabel, datum, Voortgang } from "@/components/Acties";
import { AuditStatusLabel, AuditTabs, percentageTekst, ResultaatKeuze, ResultaatLabel, TellingTabel } from "@/components/Audit";

type Vraag = AuditDetail["vragen"][number];

const GEBEURTENIS_NAMEN: Record<string, string> = {
  aangemaakt: "Concept aangemaakt", gewijzigd: "Gegevens gewijzigd", geopend: "Geopend", afgesloten: "Afgesloten", heropend: "Heropend",
  beoordeeld: "Beoordeeld", vaststelling_toegevoegd: "Vaststelling toegevoegd", vaststelling_verwijderd: "Vaststelling verwijderd",
  eisen_bijgewerkt: "Eisen bijgewerkt",
};

export default async function AuditDetailPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "audit.lezen")) return <GeenToegangMelding tekst="Je hebt geen toegang tot de interne audit." />;
  const a = await haalAudit(ctx, id);
  if (!a) notFound();
  const keuzes = a.magVoorbereiden || a.magPlannen ? await auditKeuzes(ctx) : null;
  const b = ctx.bedrijf.id;
  const laatste = a.afsluitingen[0];
  const actief = a.vragen.filter((v) => !v.vervallen);
  const vervallen = a.vragen.filter((v) => v.vervallen);
  const teBevestigen = actief.filter((v) => !v.resultaat && v.vorigResultaat).length;
  const boeken = BOEK_CODES.filter((c) => a.vragen.some((v) => v.boek === c));

  return (
    <>
      <AuditTabs actief="compliance" />
      <p className="geen-print"><Link href="/audit">← Interne audit</Link></p>
      <h1>{a.nummer} · {a.titel}</h1>
      <p>{a.soortNaam} van {ctx.bedrijf.naam} · <AuditStatusLabel status={a.status} />
        {a.checklijst && <span className="uitleg"> · checklijst versie {a.checklijst.versie}</span>}
        {a.vorige && <> · vorige audit: <Link href={`/audit/${a.vorige.id}`}>{a.vorige.nummer}</Link></>}
        {a.opvolger && <> · volgende audit: <Link href={`/audit/${a.opvolger.id}`}>{a.opvolger.nummer}</Link></>}
      </p>

      {a.status === "concept" && (
        <div className="melding melding-concept">
          <p><strong>Concept – nog niet geopend.</strong> Je kan de audit voorbereiden (auditoren, omvang, GPP en JAP, bewijsdocumenten).
            Zolang het een concept is, volgen de eisen automatisch de nieuwste checklijst en de eigen eisen. Beoordelen kan pas na het openen.</p>
          {a.magBeheren && (
            <ActieFormulier actie={openAuditActie} knop="Audit openen">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="auditId" value={a.id} />
            </ActieFormulier>
          )}
        </div>
      )}
      {a.status === "afgesloten" && (
        <div className="melding">
          <p><strong>Afgesloten op {datum(a.afgeslotenOp)}</strong>{laatste && <> (versie {laatste.versie}{laatste.vermelding ? `, ${laatste.vermelding}` : ""})</>}.
            Deze audit wijzigt niet meer, tenzij ze heropend wordt.</p>
        </div>
      )}
      {a.status === "geopend" && a.vorige && (
        <p className="uitleg">Naast elke eis zie je het resultaat van {a.vorige.nummer} en de acties die toen gemaakt werden, met hun stand van vandaag.</p>
      )}

      <h2>Resultaat</h2>
      <p>Percentage conform: <span className="percentage">{percentageTekst(a.telling.totaal.percentage)}</span>
        <span className="uitleg"> (OK gedeeld door OK + NOK; NVT telt niet mee. Een hulpmiddel, geen wettelijk oordeel.)</span></p>
      <TellingTabel boeken={a.telling.boeken} totaal={a.telling.totaal} />

      <Gegevens a={a} keuzes={keuzes} b={b} />

      {a.status === "geopend" && a.magBeheren && (
        <section className="vak geen-print">
          <h2>Afsluiten</h2>
          {a.blokkades.onbeoordeeld.length + a.blokkades.nokZonderActie.length > 0 ? (
            <div className="melding melding-concept">
              <p>Afsluiten kan nog niet:</p>
              <ul>
                {a.blokkades.onbeoordeeld.length > 0 && <li>{a.blokkades.onbeoordeeld.length} {a.blokkades.onbeoordeeld.length === 1 ? "eis is" : "eisen zijn"} nog niet beoordeeld.</li>}
                {a.blokkades.nokZonderActie.map((v) => <li key={v.id}>NOK zonder actie: <a href={`#eis-${v.id}`}>{v.label}</a></li>)}
              </ul>
            </div>
          ) : <p className="uitleg">Alle eisen zijn beoordeeld en elke NOK heeft een actie. KIS bewaart bij het afsluiten een vaste versie
            en maakt het concept voor de volgende audit aan.</p>}
          <ActieFormulier actie={sluitAuditAfActie} knop={laatste ? `Opnieuw afsluiten (versie ${laatste.versie + 1})` : "Audit afsluiten"}>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
            <label>Datum van afsluiting<input type="date" name="afgeslotenOp" required max={vandaagInBelgie()} defaultValue={vandaagInBelgie()} /></label>
            <label>Vermelding (optioneel)<input name="vermelding" maxLength={MAX_AFSLUIT_VERMELDING} placeholder="Bv. besproken op het comité PBW van 12/01" /></label>
          </ActieFormulier>
        </section>
      )}
      {a.status === "afgesloten" && a.magBeheren && (
        <details className="vak geen-print">
          <summary>Audit heropenen</summary>
          {a.magHeropenen ? (
            <>
              <p className="uitleg">Iets vergeten of aan te passen? Heropen de audit met een reden. Opnieuw afsluiten geeft een nieuwe versie met een nieuwe datum;
                de vorige versie blijft bewaard.</p>
              <ActieFormulier actie={heropenAuditActie} knop="Heropenen">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="auditId" value={a.id} />
                <label>Reden <span className="verplicht">(verplicht)</span><input name="reden" required maxLength={MAX_HEROPEN_REDEN} /></label>
              </ActieFormulier>
            </>
          ) : <p className="uitleg">Heropenen kan niet meer: de volgende audit ({a.opvolger?.nummer}) is al geopend of afgesloten.</p>}
        </details>
      )}

      <h2>Eisen</h2>
      {a.magBeoordelen && teBevestigen > 0 && (
        <div className="vak geen-print">
          <p>{teBevestigen} {teBevestigen === 1 ? "eis heeft" : "eisen hebben"} nog geen beoordeling maar wel een resultaat uit de vorige audit.
            Bevestig het vorige resultaat per eis, per boek of in één keer. Dat is een bewuste beoordeling: je naam en de datum worden bewaard.</p>
          <ActieFormulier actie={bevestigVorigeActie} knop="Alle vorige resultaten bevestigen">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
          </ActieFormulier>
        </div>
      )}
      {boeken.map((boek) => {
        const vs = actief.filter((v) => v.boek === boek);
        if (vs.length === 0) return null;
        const t = a.telling.boeken.find((x) => x.boek === boek)?.telling;
        const bevestig = vs.filter((v) => !v.resultaat && v.vorigResultaat).length;
        return (
          <details key={boek} className="audit-boek" id={`boek-${boek}`} open={a.status !== "afgesloten"}>
            <summary>{boekNaam(boek)} <span className="uitleg">· {vs.length} eisen{t && <> · {t.open} te beoordelen · {percentageTekst(t.percentage)} conform</>}</span></summary>
            {a.magBeoordelen && bevestig > 0 && (
              <ActieFormulier actie={bevestigVorigeActie} knop={`Vorige resultaten van dit boek bevestigen (${bevestig})`} className="formulier-rij geen-print">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="auditId" value={a.id} />
                <input type="hidden" name="boek" value={boek} />
              </ActieFormulier>
            )}
            {vs.map((v) => <Eis key={v.id} a={a} v={v} b={b} />)}
          </details>
        );
      })}

      {a.magBeoordelen && (
        <details className="vak vak-invoer geen-print">
          <summary>Vaststelling buiten de checklijst toevoegen</summary>
          <p className="uitleg">Voor iets wat je tijdens de audit vaststelt en niet in de checklijst staat. Ze gaat mee naar de volgende audit om opnieuw te beoordelen.</p>
          <ActieFormulier actie={vrijeVaststellingActie} knop="Toevoegen">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
            <EisVelden />
            <ResultaatKeuze />
            <label>Vaststelling<textarea name="vaststelling" rows={3} maxLength={MAX_VASTSTELLING} /></label>
          </ActieFormulier>
        </details>
      )}

      {vervallen.length > 0 && (
        <details className="vak">
          <summary>Vervallen eisen ({vervallen.length})</summary>
          <p className="uitleg">Deze eisen staan niet meer in de checklijst of de eigen eisen. Ze tellen niet mee; eerdere beoordelingen blijven zichtbaar.</p>
          {vervallen.map((v) => <Eis key={v.id} a={a} v={v} b={b} />)}
        </details>
      )}

      <h2>Acties uit deze audit ({a.alleActies.length})</h2>
      <p className="uitleg">Elke actie bestaat één keer: het GPP en het JAP verwijzen ernaar. Zo is de audit de basis van het preventieplan.</p>
      {a.alleActies.length === 0 ? <p className="uitleg">Nog geen acties.</p>
        : a.magActiesOpenen ? <ActiesTabel acties={a.alleActies} />
          : <ul>{a.alleActies.map((x) => <li key={x.id}>{x.nummer} · {x.titel} <ActieStatusLabel status={x.status} /></li>)}</ul>}
      {a.magPlannen && keuzes && a.alleActies.length > 0 && keuzes.plannen.length > 0 && (
        <details className="vak vak-invoer geen-print">
          <summary>Acties opnemen in een GPP of JAP</summary>
          <ActieFormulier actie={auditActiesInPlanActie} knop="Opnemen">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
            <label>Plan
              <select name="planId" defaultValue={a.japId ?? a.gppId ?? ""} required>
                {keuzes.plannen.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>Acties (al opgenomen acties worden overgeslagen)</legend>
              {a.alleActies.filter((x) => x.status !== "geschrapt").map((x) => (
                <label key={x.id} className="vinkje"><input type="checkbox" name="actieIds" value={x.id} defaultChecked /> {x.nummer} · {x.titel}{x.plannen ? ` (${x.plannen})` : ""}</label>
              ))}
            </fieldset>
          </ActieFormulier>
        </details>
      )}

      <h2>Versies</h2>
      {a.afsluitingen.length === 0 ? <p className="uitleg">Nog niet afgesloten.</p> : (
        <table className="tabel">
          <thead><tr><th>Versie</th><th>Afgesloten op</th><th>Vermelding</th><th>Geregistreerd</th></tr></thead>
          <tbody>
            {a.afsluitingen.map((f) => (
              <tr key={f.versie}>
                <td><Link href={`/audit/${a.id}/versie/${f.versie}`}>Versie {f.versie}</Link></td>
                <td>{datum(f.afgeslotenOp)}</td><td>{f.vermelding}</td><td>{tijd(f.geregistreerdOp)} door {f.door}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <details className="vak">
        <summary>Historiek ({a.historiek.length})</summary>
        <table className="tabel">
          <thead><tr><th>Wanneer</th><th>Wat</th><th>Wie</th><th>Details</th></tr></thead>
          <tbody>
            {a.historiek.map((h) => (
              <tr key={h.id}>
                <td className="nowrap">{tijd(h.tijdstip)}</td>
                <td>{GEBEURTENIS_NAMEN[h.soort] ?? h.soort}</td>
                <td>{h.door ?? ""}</td>
                <td>{historiekDetail(h.soort, h.gegevens as Record<string, unknown> | null, h.toelichting)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function historiekDetail(soort: string, g: Record<string, unknown> | null, toelichting: string | null): string {
  const delen: string[] = [];
  if (toelichting) delen.push(toelichting);
  if (g && soort === "beoordeeld") delen.push(`${g.categorie ?? ""}: ${String(g.oud ?? "—").toUpperCase()} → ${String(g.nieuw ?? "—").toUpperCase()}`);
  if (g && (soort === "vaststelling_toegevoegd" || soort === "vaststelling_verwijderd")) delen.push(String(g.categorie ?? ""));
  if (g && soort === "afgesloten" && g.versie) delen.push(`Versie ${g.versie}, ${datum(String(g.afgesloten_op ?? ""))}`);
  if (g && soort === "gewijzigd" && Array.isArray(g.wijzigingen)) delen.push((g.wijzigingen as { veld: string }[]).map((w) => w.veld).join(", "));
  return delen.join(" · ");
}

function Gegevens({ a, keuzes, b }: { a: AuditDetail; keuzes: Awaited<ReturnType<typeof auditKeuzes>> | null; b: string }) {
  const gpps = keuzes?.plannen.filter((p) => p.soort === "gpp") ?? [];
  const japs = keuzes?.plannen.filter((p) => p.soort === "jap") ?? [];
  return (
    <>
      <h2>Gegevens</h2>
      <table className="tabel kenmerken">
        <tbody>
          <tr><th>Auditoren</th><td className="vrije-tekst">{a.auditoren || <span className="uitleg">Nog niet ingevuld</span>}</td></tr>
          <tr><th>Omvang</th><td className="vrije-tekst">{a.omvang || <span className="uitleg">Nog niet ingevuld</span>}</td></tr>
          <tr><th>GPP</th><td>{a.gpp ? <Link href={`/gpp-jap/plannen/${a.gpp.id}`}>{a.gpp.naam}</Link> : <span className="uitleg">Niet gekozen</span>}</td></tr>
          <tr><th>JAP</th><td>{a.jap ? <Link href={`/gpp-jap/plannen/${a.jap.id}`}>{a.jap.naam}</Link> : <span className="uitleg">Niet gekozen</span>}</td></tr>
          {a.geopendOp && <tr><th>Geopend</th><td>{tijd(a.geopendOp)}{a.geopendDoorNaam && ` door ${a.geopendDoorNaam}`}</td></tr>}
          {a.afgeslotenOp && <tr><th>Afgesloten</th><td>{datum(a.afgeslotenOp)}{a.afgeslotenDoorNaam && ` door ${a.afgeslotenDoorNaam}`}</td></tr>}
        </tbody>
      </table>
      {a.magVoorbereiden && keuzes && (
        <details className="vak geen-print">
          <summary>Gegevens wijzigen</summary>
          <ActieFormulier actie={wijzigAuditActie} knop="Bewaren" behoudInvoer>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
            <label>Titel<input name="titel" required maxLength={MAX_AUDIT_TITEL} defaultValue={a.titel} /></label>
            <label>Auditoren<textarea name="auditoren" rows={2} maxLength={MAX_AUDITOREN} defaultValue={a.auditoren ?? ""} placeholder="Namen en functies" /></label>
            <label>Omvang<textarea name="omvang" rows={2} maxLength={MAX_OMVANG} defaultValue={a.omvang ?? ""} placeholder="Welke vestigingen, afdelingen of activiteiten" /></label>
            <label>GPP waarvoor deze audit de basis is
              <select name="gppId" defaultValue={a.gppId ?? ""}>
                <option value="">Geen</option>
                {gpps.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
              </select>
            </label>
            <label>JAP
              <select name="japId" defaultValue={a.japId ?? ""}>
                <option value="">Geen</option>
                {japs.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
              </select>
            </label>
          </ActieFormulier>
        </details>
      )}
    </>
  );
}

function EisVelden() {
  return (
    <>
      <label>Boek
        <select name="boek" defaultValue="andere">
          {BOEK_CODES.map((c) => <option key={c} value={c}>{boekNaam(c)}</option>)}
        </select>
      </label>
      <label>Onderwerp <span className="verplicht">(verplicht)</span><input name="categorie" required maxLength={200} /></label>
      <label>Wat werd vastgesteld of wat is de eis <span className="verplicht">(verplicht)</span><textarea name="eis" rows={2} required maxLength={5000} /></label>
      <label>Actievoorstel (optioneel)<input name="actieTitel" maxLength={200} /></label>
    </>
  );
}

/** Eén eis in de lijst: beoordeling, vorige audit en koppelingen. Details en acties op de eispagina. */
function Eis({ a, v, b }: { a: AuditDetail; v: Vraag; b: string }) {
  const lopendeVorige = v.vorigeActies.filter((x) => x.status === "open" || x.status === "in_uitvoering");
  return (
    <article className={`audit-eis${v.vervallen ? " audit-eis-vervallen" : ""}`} id={`eis-${v.id}`}>
      <div className="eis-kop">
        <ResultaatLabel resultaat={v.resultaat} />
        <strong>{v.label}</strong>
        {v.herkomst !== "checklijst" && <span className="badge">{HERKOMST_NAMEN[v.herkomst]}</span>}
        {v.nieuw && <span className="badge status-nieuw">Nieuw sinds de vorige audit</span>}
        {v.vervallen && <span className="badge">Vervallen</span>}
        {v.resultaat === "nok" && v.acties.filter((x) => x.status !== "geschrapt").length === 0 && <span className="badge badge-verstreken">NOK zonder actie</span>}
      </div>
      <p className="eis-tekst">{v.eis}</p>
      {v.vaststelling && <p className="vrije-tekst"><em>Vaststelling:</em> {v.vaststelling}</p>}
      {v.beoordeeldOp && <p className="uitleg">Beoordeeld {tijd(v.beoordeeldOp)}{v.beoordeeldDoorNaam && ` door ${v.beoordeeldDoorNaam}`}</p>}
      {(v.vorigResultaat || v.vorigeActies.length > 0) && (
        <p className="uitleg">Vorige audit: {v.vorigResultaat ? <ResultaatLabel resultaat={v.vorigResultaat} /> : "niet beoordeeld"}
          {v.vorigeVaststelling && <> · {v.vorigeVaststelling}</>}
          {v.vorigeActies.length > 0 && <> · acties toen: {v.vorigeActies.map((x, i) => <span key={x.id}>{i > 0 && ", "}{x.nummer} <ActieStatusLabel status={x.status} /></span>)}</>}
          {lopendeVorige.length > 0 && !v.resultaat && <> · nog lopend: koppel ze aan deze eis als ze nog nodig zijn.</>}
        </p>
      )}
      {(v.acties.length > 0 || v.documenten.length > 0 || v.logboek.length > 0) && (
        <ul>
          {v.acties.map((x) => (
            <li key={x.id}>Actie {a.magActiesOpenen ? <Link href={`/gpp-jap/acties/${x.id}`}>{x.nummer}</Link> : x.nummer} · {x.titel} <ActieStatusLabel status={x.status} /> <Voortgang waarde={x.voortgang} status={x.status} /></li>
          ))}
          {v.documenten.map((d) => <li key={d.koppelingId}>Document {d.zichtbaar ? <Link href={`/bibliotheek/${d.id}`}>{d.nummer}</Link> : d.nummer} · {d.titel}</li>)}
          {v.logboek.map((l) => <li key={l.koppelingId}>Logboek {l.zichtbaar ? <Link href={`/logboek/${l.id}`}>{l.nummer}</Link> : l.nummer} · {l.titel}</li>)}
        </ul>
      )}
      {a.magBeoordelen && !v.vervallen && (
        <div className="geen-print">
          <ActieFormulier actie={beoordeelActie} knop="Bewaren" className="formulier-rij" behoudInvoer>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="auditId" value={a.id} />
            <input type="hidden" name="vraagId" value={v.id} />
            <ResultaatKeuze waarde={v.resultaat} />
            <label>Vaststelling<textarea name="vaststelling" rows={1} maxLength={MAX_VASTSTELLING} defaultValue={v.vaststelling ?? ""} /></label>
          </ActieFormulier>
          {!v.resultaat && v.vorigResultaat && (
            <ActieFormulier actie={bevestigVorigeActie} knop="Vorig resultaat bevestigen" className="formulier-rij">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="auditId" value={a.id} />
              <input type="hidden" name="vraagId" value={v.id} />
            </ActieFormulier>
          )}
        </div>
      )}
      {(a.magVoorbereiden || v.acties.length > 0 || v.actieTitel) && (
        <p className="geen-print"><Link href={`/audit/${a.id}/eis/${v.id}`}>
          {a.magBeoordelen ? "Actie, bewijs en details →" : a.magVoorbereiden ? "Bewijs en details →" : "Details →"}
        </Link></p>
      )}
    </article>
  );
}
