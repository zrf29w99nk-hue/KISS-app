import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import { actieKeuzes, documentenVanActie, haalActie } from "@/kern/acties";
import { lijstDocumenten } from "@/kern/documenten";
import { auditVanEisen } from "@/kern/audit";
import {
  ACTIE_GEBEURTENIS_NAMEN, ACTIE_STATUS_NAMEN, ACTIE_VELD_NAMEN, EFFECTIVITEIT_NAMEN, EFFECTIVITEIT_UITLEG, MAX_EVALUATIE, MAX_NOTITIE, MAX_REDEN, OPVOLG_STATUSSEN, PRIORITEIT_NAMEN, planNaam,
  codexBoekNaam, functieNaam, vandaagInBelgie, type Prioriteit,
} from "@/kern/actie-regels";
import { KOPPELTYPE_NAMEN } from "@/kern/logboek-verwerking";
import {
  koppelDocumentActie, ontkoppelDocumentActie, actieBijlagenActie, evalueerActieActie, haalUitPlanActie, vervolgactieActie, neemOpInPlanActie, schrapActieActie, verwijderActieBijlageActie, volgActieOpActie, wijzigActieActie,
  wisActieActie,
} from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { BijlagenToevoegen } from "@/components/LogboekFormulieren";
import { tijd } from "@/components/LogboekLijst";
import { ActieStatusLabel, ActieVelden, datum, Deadline, Voortgang } from "@/components/Acties";

type Zoek = Record<string, string | string[] | undefined>;

/** Leesbare waarde van een veld in de historiek. */
function waarde(veld: string, x: unknown, namen: Record<string, string>): string {
  if (x === null || x === undefined || x === "") return "leeg";
  const t = String(x);
  if (["verantwoordelijke_id", "eenheid_id", "verantwoordelijke_eenheid_id", "verantwoordelijke_extern_id"].includes(veld)) return namen[t] ?? "(onbekend)";
  if (veld === "verantwoordelijke_functie") return functieNaam(t) ?? t;
  if (veld === "codex_boek") return codexBoekNaam(t) ?? t;
  if (veld === "deadline" || veld === "uitgevoerd_op") return datum(t);
  if (veld === "status") return ACTIE_STATUS_NAMEN[t as keyof typeof ACTIE_STATUS_NAMEN] ?? t;
  if (veld === "prioriteit") return PRIORITEIT_NAMEN[t as Prioriteit] ?? t;
  if (veld === "voortgang") return `${t} %`;
  if (veld === "vervolg_nodig") return t === "true" ? "ja" : "nee";
  return t;
}

function omschrijving(h: { soort: string; gegevens: unknown }, namen: Record<string, string>): string {
  const d = (h.gegevens ?? {}) as Record<string, unknown>;
  switch (h.soort) {
    case "gewijzigd":
      return ((d.wijzigingen ?? []) as { veld: string; oud?: unknown; nieuw?: unknown }[]).map((w) =>
        "oud" in w || "nieuw" in w
          ? `${ACTIE_VELD_NAMEN[w.veld] ?? w.veld}: ${waarde(w.veld, w.oud, namen)} → ${waarde(w.veld, w.nieuw, namen)}`
          : `${ACTIE_VELD_NAMEN[w.veld] ?? w.veld} gewijzigd`).join("; ");
    case "in_plan": case "uit_plan":
      return planNaam({ soort: String(d.soort), beginjaar: Number(d.beginjaar), eindjaar: Number(d.eindjaar) });
    case "gekoppeld": case "ontkoppeld":
      return d.type === "logboekitem" ? "logboekitem" : d.type === "actie" ? "andere actie (vervolg)" : KOPPELTYPE_NAMEN[String(d.type)] ?? String(d.type ?? "");
    default: return "";
  }
}

const grootte = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function ActieDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Zoek> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await actiefBedrijf();
  const a = await haalActie(ctx, id);
  if (!a) notFound();
  const keuzes = a.magBeheren ? await actieKeuzes(ctx) : null;
  const documenten = await documentenVanActie(ctx, a.id);
  const audits = await auditVanEisen(ctx, a.bronnen.filter((br) => br.bronType === "audit_vraag").map((br) => br.bronId));
  const kiesbareDocumenten = a.magBeheren && heeftRecht(ctx, "bibliotheek.lezen")
    ? (await lijstDocumenten(ctx, { weergave: "alles", limiet: 500 })).filter((d) => !documenten.some((x) => x.documentId === d.id))
    : [];
  const b = ctx.bedrijf.id;
  const lopend = a.status === "open" || a.status === "in_uitvoering";
  const nietInPlan = keuzes?.plannen.filter((p) => !a.plannen.some((x) => x.planId === p.id)) ?? [];

  return (
    <>
      <p>{a.magLezen ? <Link href="/gpp-jap">← Acties</Link> : <Link href="/taken">← Mijn taken</Link>}</p>
      <h1>{a.nummer} · {a.titel}</h1>

      {sp.nieuw === "logboek" && <p className="ok" role="status">Actie aangemaakt en gekoppeld aan het logboekitem.</p>}
      {a.onvolledig && (
        <div className="melding melding-concept">
          <p><strong>Planning onvolledig.</strong> {!a.verantwoordelijke && "Er is nog geen verantwoordelijke. "}
            {!a.deadline && !a.geplandJaar && "Er is nog geen deadline of gepland jaar. "}
            {a.plannen.length === 0 && "De actie staat nog in geen enkel plan. "}
            {a.magBeheren ? "Vul dit hieronder aan wanneer je het weet; het is niet verplicht." : "Iemand die acties beheert, vult dit aan."}</p>
        </div>
      )}
      {a.ikVerantwoordelijk && lopend && <p className="melding">Dit is een taak voor jou: je kan ze hieronder opvolgen.</p>}

      <dl className="kenmerken">
        <dt>Status</dt><dd><ActieStatusLabel status={a.status} />
          {a.status === "uitgevoerd" && a.uitgevoerdOp && <> op {datum(a.uitgevoerdOp)}</>}
          {a.status === "geschrapt" && <span className="uitleg"> · {a.geschraptReden}</span>}</dd>
        <dt>Voortgang</dt><dd><Voortgang waarde={a.voortgang} status={a.status} /></dd>
        <dt>Verantwoordelijke</dt><dd>{a.verantwoordelijke ?? <span className="uitleg">Nog niet bepaald</span>}
          {a.verantwoordelijkeFunctie && <span className="uitleg"> (functie)</span>}
          {a.verantwoordelijkeEenheidId && <span className="uitleg"> (afdeling of vestiging)</span>}
          {a.verantwoordelijkeExternId && <span className="uitleg"> (externe organisatie)</span>}</dd>
        <dt>Deadline</dt><dd>{a.deadline ? <Deadline a={{ ...a, geplandJaar: null }} /> : <span className="uitleg">Geen</span>}</dd>
        <dt>Gepland jaar</dt><dd>{a.geplandJaar ?? <span className="uitleg">Niet bepaald</span>}
          {a.geplandJaar && <span className="uitleg">{a.geplandJaarManueel ? " (gekozen)" : " (automatisch volgens prioriteit)"}</span>}
          {lopend && a.geplandJaar && a.geplandJaar < Number(vandaagInBelgie().slice(0, 4)) && <> <span className="badge badge-verstreken">Achterstallig</span></>}</dd>
        <dt>Prioriteit</dt><dd>{a.prioriteit ? PRIORITEIT_NAMEN[a.prioriteit as Prioriteit] : <span className="uitleg">Niet bepaald</span>}</dd>
        <dt>Vestiging of afdeling</dt><dd>{a.eenheid ?? <span className="uitleg">Hele bedrijf / niet bepaald</span>}</dd>
        <dt>Domein</dt><dd>{a.domein ?? <span className="uitleg">Niet bepaald</span>}</dd>
        <dt>Codexboek</dt><dd>{codexBoekNaam(a.codexBoek) ?? <span className="uitleg">Niet bepaald</span>}</dd>
        {a.middelen && <><dt>Geraamde middelen</dt><dd>{a.middelen}</dd></>}
        <dt>Plannen</dt>
        <dd>{a.plannen.length === 0 ? <span className="uitleg">Niet ingepland</span>
          : a.plannen.map((p, i) => <span key={p.opnameId}>{i > 0 && ", "}{a.magLezen ? <Link href={`/gpp-jap/plannen/${p.planId}`}>{p.naam}</Link> : p.naam}</span>)}</dd>
        <dt>Aangemaakt</dt><dd>{tijd(a.aangemaaktOp)} door {a.aangemaaktDoorNaam}</dd>
        {a.gewijzigdOp.getTime() !== a.aangemaaktOp.getTime() && <><dt>Laatst gewijzigd</dt><dd>{tijd(a.gewijzigdOp)} door {a.gewijzigdDoorNaam}</dd></>}
      </dl>

      <h2>Omschrijving</h2>
      {a.omschrijving ? <p className="vrije-tekst">{a.omschrijving}</p> : <p className="uitleg">Geen omschrijving.</p>}

      {a.magOpvolgen && (
        <section className="vak vak-verwerking">
          <h2>Opvolging</h2>
          <p className="uitleg">Status, voortgang en een korte notitie. Uitgevoerd zet de voortgang op 100 %.</p>
          <ActieFormulier actie={volgActieOpActie} knop="Opvolging bewaren" behoudInvoer>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="actieId" value={a.id} />
            <label>Status
              <select name="status" defaultValue={a.status === "geschrapt" ? "open" : a.status}>
                {OPVOLG_STATUSSEN.map((s) => <option key={s} value={s}>{ACTIE_STATUS_NAMEN[s]}{a.status === "geschrapt" && s === "open" ? " (heropenen)" : ""}</option>)}
              </select>
            </label>
            <label>Voortgang (%)<input type="number" name="voortgang" min={0} max={100} step={5} defaultValue={a.voortgang} /></label>
            <label>Uitgevoerd op (enkel bij Uitgevoerd; leeg = vandaag)<input type="date" name="uitgevoerdOp" max={vandaagInBelgie()} defaultValue={a.uitgevoerdOp ?? ""} /></label>
            <label>Notitie (optioneel)<textarea name="notitie" rows={2} maxLength={MAX_NOTITIE} placeholder="Bv. offerte aangevraagd, materiaal besteld" /></label>
          </ActieFormulier>
        </section>
      )}

      {(a.vervolgVan.length > 0 || a.vervolgacties.length > 0) && (
        <>
          <h2>Vervolg</h2>
          <ul>
            {a.vervolgVan.map((v) => <li key={`van${v.id}`}>Vervolg op <Link href={`/gpp-jap/acties/${v.id}`}>{v.nummer} · {v.titel}</Link> <ActieStatusLabel status={v.status} /></li>)}
            {a.vervolgacties.map((v) => <li key={`na${v.id}`}>Vervolgactie <Link href={`/gpp-jap/acties/${v.id}`}>{v.nummer} · {v.titel}</Link> <ActieStatusLabel status={v.status} /></li>)}
          </ul>
        </>
      )}

      {a.status === "uitgevoerd" && (
        <section className="vak">
          <h2>Evaluatie</h2>
          {a.effectiviteit && (
            <p><span className={`status status-${a.effectiviteit === "vervolg_nodig" ? "in_uitvoering" : "uitgevoerd"}`}>{EFFECTIVITEIT_NAMEN[a.effectiviteit]}</span>
              <span className="uitleg"> · {EFFECTIVITEIT_UITLEG[a.effectiviteit]}</span></p>
          )}
          {a.evaluatie ? <p className="vrije-tekst">{a.evaluatie}</p> : <p className="uitleg">Nog geen evaluatie ingevuld.</p>}
          {a.geevalueerdOp && <p className="uitleg">Laatst geëvalueerd {tijd(a.geevalueerdOp)} door {a.geevalueerdDoorNaam}.</p>}
          {a.magBeheren && (
            <ActieFormulier actie={evalueerActieActie} knop="Evaluatie bewaren" behoudInvoer>
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="actieId" value={a.id} />
              <label>Evaluatie (optioneel)<textarea name="evaluatie" rows={3} maxLength={MAX_EVALUATIE} defaultValue={a.evaluatie ?? ""}
                placeholder="Werkt de maatregel? Wat is er nog nodig?" /></label>
              <label className="vinkje"><input type="checkbox" name="vervolgNodig" value="ja" defaultChecked={a.vervolgNodig} /> Er is een vervolg nodig</label>
              <p className="uitleg">Vervolg: neem deze actie op in een later JAP of GPP (bij Plannen) of maak hieronder een vervolgactie.
                Zonder vervolg telt de actie als doeltreffend, afgeleid door KIS.</p>
            </ActieFormulier>
          )}
        </section>
      )}

      <h2>Herkomst</h2>
      {a.bronnen.length === 0 ? <p className="uitleg">Rechtstreeks aangemaakt, niet vanuit een ander hoofdstuk.</p> : (
        <ul>
          {a.bronnen.map((br) => (
            <li key={br.id}>
              {br.link ? <Link href={`/logboek/${br.bronId}`}>{br.nummer}</Link>
                : audits[br.bronId] ? <Link href={`/audit/${audits[br.bronId]}/eis/${br.bronId}`}>{br.nummer}</Link> : br.nummer} · <strong>{br.titel}</strong>
              <span className="uitleg"> · gemeld {tijd(br.geregistreerdOp)}{br.auteur ? ` door ${br.auteur}` : ""}
                {br.ontkoppeldOp ? ` · ontkoppeld op ${tijd(br.ontkoppeldOp)}` : ""}</span>
              {br.tekst && <p className="vrije-tekst">{br.tekst}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="uitleg">De herkomst is een vaste vermelding van wat er op dat moment gemeld werd. Ze blijft bewaard, ook als het logboekitem of de auditeis later wijzigt of verdwijnt.</p>

      <h2>Bijlagen</h2>
      {a.bijlagen.length === 0 ? <p className="uitleg">Geen bijlagen.</p> : (
        <ul className="bijlagen">
          {a.bijlagen.map((f) => (
            <li key={f.gebruikId}>
              <a href={`/bestanden/${f.bestandId}`}>{f.naam}</a><span className="uitleg"> · {grootte(f.grootte)}</span>
              {a.magBeheren && (
                <ActieFormulier actie={verwijderActieBijlageActie} knop="Loskoppelen" className="formulier-rij inline" gevaar>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="actieId" value={a.id} />
                  <input type="hidden" name="gebruikId" value={f.gebruikId} />
                </ActieFormulier>
              )}
            </li>
          ))}
        </ul>
      )}
      {a.magOpvolgen && (
        <BijlagenToevoegen actie={actieBijlagenActie} bedrijfId={b} itemId={a.id} regels={{ maxGrootte: MAX_GROOTTE, extensies: TOEGELATEN_EXTENSIES }} />
      )}

      <h2>Intern beschikbaar document</h2>
      {documenten.length === 0 ? <p className="uitleg">Geen document gekoppeld.</p> : (
        <ul>
          {documenten.map((d) => (
            <li key={d.koppelingId}>
              {d.zichtbaar ? <><Link href={`/bibliotheek/${d.documentId}`}>{d.nummer}</Link> · {d.titel}
                {!d.geldendeVersie && <span className="uitleg"> (nog geen geldende versie)</span>}</>
                : <span className="uitleg">Een document uit de bibliotheek (niet zichtbaar voor jou)</span>}
              {a.magBeheren && (
                <ActieFormulier actie={ontkoppelDocumentActie} knop="Loskoppelen" className="formulier-rij inline" gevaar>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="actieId" value={a.id} />
                  <input type="hidden" name="koppelingId" value={d.koppelingId} />
                </ActieFormulier>
              )}
            </li>
          ))}
        </ul>
      )}
      {a.magBeheren && kiesbareDocumenten.length > 0 && (
        <ActieFormulier actie={koppelDocumentActie} knop="Document koppelen" className="formulier-rij">
          <input type="hidden" name="bedrijfId" value={b} />
          <input type="hidden" name="actieId" value={a.id} />
          <select name="documentId" aria-label="Document uit de bibliotheek">
            {kiesbareDocumenten.map((d) => <option key={d.id} value={d.id}>{d.nummer} · {d.titel}</option>)}
          </select>
        </ActieFormulier>
      )}

      {a.magBeheren && keuzes && (
        <>
          <section className="vak">
            <h2>Plannen</h2>
            {a.plannen.length > 0 && (
              <ul>
                {a.plannen.map((p) => (
                  <li key={p.opnameId}>
                    <Link href={`/gpp-jap/plannen/${p.planId}`}>{p.naam}</Link>{p.titel !== p.naam && <span className="uitleg"> · {p.titel}</span>}
                    <ActieFormulier actie={haalUitPlanActie} knop="Uit dit plan halen" className="formulier-rij inline" gevaar>
                      <input type="hidden" name="bedrijfId" value={b} />
                      <input type="hidden" name="actieId" value={a.id} />
                      <input type="hidden" name="planId" value={p.planId} />
                    </ActieFormulier>
                  </li>
                ))}
              </ul>
            )}
            {nietInPlan.length > 0 ? (
              <ActieFormulier actie={neemOpInPlanActie} knop="Opnemen" className="formulier-rij">
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="actieId" value={a.id} />
                <select name="planId" aria-label="Plan">{nietInPlan.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}</select>
              </ActieFormulier>
            ) : keuzes.plannen.length === 0 && <p className="uitleg">Nog geen plannen. Maak een GPP of JAP aan onder <Link href="/gpp-jap/plannen">GPP en JAP</Link>.</p>}
            <p className="uitleg">Een actie kan in een GPP én in een of meer JAP&apos;s staan. Het blijft dezelfde actie.</p>
          </section>

          <details className="vak">
            <summary>Vervolgactie maken</summary>
            <p className="uitleg">Een nieuwe actie die aan deze actie gekoppeld blijft, bv. een extra maatregel. Neem ze eventueel meteen op in het JAP van volgend jaar of in het GPP.</p>
            <ActieFormulier actie={vervolgactieActie} knop="Vervolgactie aanmaken">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="actieId" value={a.id} />
              <ActieVelden keuzes={keuzes} metPlannen waarde={{ titel: `Vervolg: ${a.titel}`.slice(0, 200), omschrijving: null, verantwoordelijkeId: a.verantwoordelijkeId,
                deadline: null, prioriteit: a.prioriteit, eenheidId: a.eenheidId, domein: a.domein, middelen: null }} />
            </ActieFormulier>
          </details>

          <section className="vak">
            <h2>Gegevens wijzigen</h2>
            <ActieFormulier actie={wijzigActieActie} knop="Bewaren" behoudInvoer>
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="actieId" value={a.id} />
              <ActieVelden keuzes={keuzes} waarde={a} />
            </ActieFormulier>
          </section>

          {a.status !== "geschrapt" && (
            <details className="verwijderen">
              <summary>Actie schrappen</summary>
              <p className="uitleg">Voor een actie die niet (meer) uitgevoerd wordt. Ze blijft zichtbaar met de reden, ook in de plannen. Heropenen kan via de opvolging.</p>
              <ActieFormulier actie={schrapActieActie} knop="Schrappen" className="formulier-rij" gevaar>
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="actieId" value={a.id} />
                <input name="reden" required maxLength={MAX_REDEN} placeholder="Reden (verplicht)" aria-label="Reden van schrappen" />
              </ActieFormulier>
            </details>
          )}
          {a.magWissen && (
            <details className="verwijderen">
              <summary>Vergissing? Actie wissen</summary>
              <p className="uitleg">Enkel binnen 24 uur na aanmaken, door jezelf, zolang de actie in geen plan staat en niet gekoppeld is. Het nummer wordt niet hergebruikt.</p>
              <ActieFormulier actie={wisActieActie} knop="Wissen" className="formulier-rij" gevaar>
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="actieId" value={a.id} />
              </ActieFormulier>
            </details>
          )}
        </>
      )}

      <h2>Historiek</h2>
      <table className="tabel">
        <thead><tr><th>Wanneer</th><th>Wat</th><th>Door</th><th>Notitie</th></tr></thead>
        <tbody>
          {a.historiek.map((h) => (
            <tr key={h.id}>
              <td className="nowrap">{tijd(h.tijdstip)}</td>
              <td>{ACTIE_GEBEURTENIS_NAMEN[h.soort] ?? h.soort}{omschrijving(h, a.idNamen) && <span className="uitleg"> · {omschrijving(h, a.idNamen)}</span>}</td>
              <td>{h.doorNaam ?? "KIS"}</td>
              <td>{h.toelichting}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
