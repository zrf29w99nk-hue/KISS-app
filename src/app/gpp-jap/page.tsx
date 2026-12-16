import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { moduleBeschikbaar } from "@/kern/toegang";
import { actieKeuzes, lijstActies, magActiesBeheren } from "@/kern/acties";
import { CODEX_BOEKEN, ACTIE_STATUS_NAMEN, PRIORITEIT_NAMEN } from "@/kern/actie-regels";
import { nieuweActieActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ActiesTabel, ActiesTabs, ActieVelden } from "@/components/Acties";

type Zoek = Record<string, string | string[] | undefined>;
const een = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const LIMIET = 500;

/** Acties (stap 8): één lijst van alle acties, met GPP en JAP als plannen die ernaar verwijzen. */
export default async function Acties({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!(await moduleBeschikbaar(ctx, "gpp-jap"))) return <GeenToegangMelding tekst={`Acties, GPP en JAP zit niet in het abonnement van ${ctx.bedrijf.naam}.`} />;
  if (!heeftRecht(ctx, "acties.lezen")) {
    return <GeenToegangMelding tekst="Je hebt geen toegang tot de acties. Acties waarvoor jij verantwoordelijk bent, vind je onder Mijn taken." />;
  }
  const sp = await searchParams;
  const filter = {
    zoek: een(sp.zoek), status: een(sp.status) || "lopend", verantwoordelijke: een(sp.verantwoordelijke), planId: een(sp.plan),
    codexBoek: een(sp.codex),
    bijzonder: een(sp.bijzonder), domein: een(sp.domein), eenheidId: een(sp.eenheid), prioriteit: een(sp.prioriteit),
  };
  const [acties, keuzes] = await Promise.all([lijstActies(ctx, { ...filter, limiet: LIMIET }), actieKeuzes(ctx)]);
  const beheer = magActiesBeheren(ctx);
  const gefilterd = !!(filter.zoek || filter.status !== "lopend" || filter.verantwoordelijke || filter.planId || filter.codexBoek || filter.bijzonder
    || filter.domein || filter.eenheidId || filter.prioriteit);

  return (
    <>
      <h1>Acties, GPP en JAP</h1>
      <ActiesTabs actief="acties" />
      <p className="uitleg">
        Alle acties van {ctx.bedrijf.naam}. Een actie bestaat één keer: het globaal preventieplan (GPP) en het jaaractieplan (JAP)
        verwijzen naar dezelfde actie. Wat je hier of in een plan wijzigt, is overal meteen zichtbaar.
        {heeftRecht(ctx, "acties.instellingen") && <> <Link href="/gpp-jap/instellingen">Instellingen (domeinen)</Link></>}
      </p>

      <form className="filterbalk" method="get">
        <label>Zoeken<input name="zoek" defaultValue={filter.zoek} placeholder="Woord of nummer (ACT-2026-0001)" /></label>
        <label>Status
          <select name="status" defaultValue={filter.status}>
            <option value="lopend">Lopend (open en in uitvoering)</option>
            <option value="alle">Alle</option>
            {Object.entries(ACTIE_STATUS_NAMEN).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label>
        <label>Opvallend
          <select name="bijzonder" defaultValue={filter.bijzonder}>
            <option value="">Alles</option>
            <option value="te_plannen">Te plannen (verantwoordelijke of timing ontbreekt)</option>
            <option value="achterstallig">Achterstallig (oorspronkelijke deadline of gepland jaar voorbij)</option>
            <option value="verstreken">Huidige deadline verstreken</option>
            <option value="niet_ingepland">Niet in een plan</option>
            <option value="vervolg_nodig">Uitgevoerd, vervolg nodig</option>
            <option value="doeltreffend">Uitgevoerd, doeltreffend (afgeleid)</option>
          </select>
        </label>
        <label>Verantwoordelijke
          <select name="verantwoordelijke" defaultValue={filter.verantwoordelijke}>
            <option value="">Iedereen</option>
            <optgroup label="Persoon">
              {keuzes.personen.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.voornaam} {p.achternaam}</option>)}
            </optgroup>
            <optgroup label="Functie">
              {keuzes.functies.map((f) => <option key={f.code} value={`f:${f.code}`}>{f.naam}</option>)}
            </optgroup>
            {keuzes.eenheden.length > 0 && <optgroup label="Afdeling of vestiging">
              {keuzes.eenheden.map((e) => <option key={e.id} value={`e:${e.id}`}>{e.naam}</option>)}
            </optgroup>}
            {keuzes.externen.length > 0 && <optgroup label="Externe organisatie">
              {keuzes.externen.map((x) => <option key={x.id} value={`x:${x.id}`}>{x.naam}</option>)}
            </optgroup>}
          </select>
        </label>
        <label>Plan
          <select name="plan" defaultValue={filter.planId}>
            <option value="">Alle</option>
            {keuzes.plannen.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
          </select>
        </label>
        <label>Domein
          <select name="domein" defaultValue={filter.domein}>
            <option value="">Alle</option>
            {keuzes.domeinen.map((d) => <option key={d.code} value={d.code}>{d.naam}</option>)}
          </select>
        </label>
        <label>Codexboek
          <select name="codex" defaultValue={filter.codexBoek}>
            <option value="">Alle</option>
            {CODEX_BOEKEN.map((b) => <option key={b.code} value={b.code}>{b.naam}</option>)}
          </select>
        </label>
        <label>Vestiging of afdeling
          <select name="eenheid" defaultValue={filter.eenheidId}>
            <option value="">Alle</option>
            {keuzes.eenheden.map((e) => <option key={e.id} value={e.id}>{e.naam}</option>)}
          </select>
        </label>
        <label>Prioriteit
          <select name="prioriteit" defaultValue={filter.prioriteit}>
            <option value="">Alle</option>
            {Object.entries(PRIORITEIT_NAMEN).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label>
        <button className="knop" type="submit">Zoeken</button>
        {gefilterd && <Link href="/gpp-jap">Wissen</Link>}
      </form>

      {acties.length === 0
        ? <p className="melding">{gefilterd ? "Geen acties gevonden met deze zoekopdracht." : "Nog geen lopende acties."}</p>
        : <ActiesTabel acties={acties} />}
      {acties.length >= LIMIET && <p className="uitleg">Enkel de eerste {LIMIET} acties worden getoond. Verfijn de zoekopdracht.</p>}

      {beheer && (
        <section className="vak vak-invoer">
          <h2>Nieuwe actie</h2>
          <p className="uitleg">Enkel de titel is verplicht. Ontbreken verantwoordelijke of timing (deadline of gepland jaar), dan krijgt de actie het label &quot;Planning onvolledig&quot;.
            Een actie vanuit een logboekitem maak je op het logboekitem zelf.</p>
          <ActieFormulier actie={nieuweActieActie} knop="Actie bewaren">
            <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
            <ActieVelden keuzes={keuzes} metPlannen />
          </ActieFormulier>
        </section>
      )}
    </>
  );
}
