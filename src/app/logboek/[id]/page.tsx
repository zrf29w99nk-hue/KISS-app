import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { categorieNaam, haalLogboekitem, STATUS_NAMEN } from "@/kern/logboek";
import { categorieenVan } from "@/kern/logboek-categorieen";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import {
  archiveerActie, bewaarLogboekitem, herstelActie, verwijderBijlageActie, verwijderingOngedaanActie, verwijderLogboekitemActie,
  voegBijlagenToeActie, wijzigStatusActie,
} from "@/app/acties";
import { GEBEURTENIS_NAMEN, historiekVan, koppelOmschrijving, logboekInstellingen } from "@/kern/logboek-verwerking";
import { ActieFormulier } from "@/components/ActieFormulier";
import { BijlagenToevoegen, LogboekBewerken } from "@/components/LogboekFormulieren";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";
import { actieKeuzes, actieNummers, actiesVanLogboekitem, magActiesBeheren } from "@/kern/acties";
import { actieUitLogboekActie, koppelAanActieActie, ontkoppelActieActie } from "@/app/acties";
import { ActieVelden, ActieStatusLabel, Deadline } from "@/components/Acties";

const VELD_NAMEN: Record<string, string> = { titel: "titel", tekst: "tekst", categorie: "categorie", vertrouwelijk: "vertrouwelijkheid" };

/** Korte omschrijving van een gebeurtenis in de historiek (nooit de inhoud zelf). */
function omschrijving(g: { soort: string; statusVoor: string; statusNa: string; gegevens: unknown },
  omschrijf: (k: { type: string; id: string }) => string = koppelOmschrijving): string {
  const d = (g.gegevens ?? {}) as Record<string, unknown>;
  switch (g.soort) {
    case "status_gewijzigd": {
      const overgang = `${STATUS_NAMEN[g.statusVoor] ?? g.statusVoor} → ${STATUS_NAMEN[g.statusNa] ?? g.statusNa}`;
      if (g.statusNa !== "verwerkt" || !Array.isArray(d.koppelingen)) return overgang;
      // Automatisch vastgelegd bij Verwerkt: naar welke hoofdstukken het item toen gekoppeld was.
      const doelen = (d.koppelingen as { type: string; id: string }[]).map(omschrijf);
      return `${overgang}; verwerkt naar: ${doelen.length ? doelen.join(", ") : "nog geen hoofdstuk gekoppeld"}`;
    }
    case "aangevuld": return Array.isArray(d.velden) ? d.velden.map((v) => VELD_NAMEN[String(v)] ?? String(v)).join(", ") : "";
    case "bijlage_toegevoegd": case "bijlage_losgekoppeld": return String(d.naam ?? "");
    case "gearchiveerd": return d.automatisch ? "automatisch, na de termijn zonder activiteit" : "";
    case "gekoppeld": case "ontkoppeld": return omschrijf({ type: String(d.type ?? ""), id: String(d.id ?? "") });
    default: return "";
  }
}

const grootte = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function LogboekDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "logboek.invoeren")) return <GeenToegangMelding tekst="Je hebt geen toegang tot het logboek." />;
  // Bestaat niet in dit bedrijf of niet zichtbaar voor jou: in beide gevallen "niet gevonden".
  const item = await haalLogboekitem(ctx, id);
  if (!item) notFound();
  const [historiek, instellingen, categorieen] = await Promise.all([historiekVan(ctx, id), logboekInstellingen(ctx), categorieenVan(ctx)]);
  const koppelingen = historiek?.koppelingen ?? [];
  // Stap 8: gekoppelde acties met hun actuele gegevens, en nummers in plaats van interne id's.
  const actiesHier = await actiesVanLogboekitem(ctx, id);
  const actieIds = [...koppelingen.flatMap((k) => [k.doelType === "actie" ? k.doelId : "", k.bronType === "actie" ? k.bronId : ""]),
    ...(historiek?.gebeurtenissen ?? []).flatMap((g) => {
      const d = (g.gegevens ?? {}) as { type?: string; id?: string; koppelingen?: { type: string; id: string }[] };
      return [d.type === "actie" ? String(d.id) : "", ...(d.koppelingen ?? []).filter((x) => x.type === "actie").map((x) => x.id)];
    })].filter(Boolean);
  const nummers = await actieNummers(ctx, actieIds);
  const omschrijf = (k: { type: string; id: string }) => koppelOmschrijving(k.type === "actie" ? { type: k.type, id: nummers[k.id] ?? "" } : k);
  const naarActie = item.magVerwerken && magActiesBeheren(ctx) && !item.verwijderdOp;
  const keuzes = naarActie ? await actieKeuzes(ctx) : null;
  const b = ctx.bedrijf.id;
  const verwijderd = !!item.verwijderdOp;
  const gearchiveerd = !!item.gearchiveerdOp;

  return (
    <>
      <p><Link href="/logboek">← Logboek</Link></p>
      <h1>{item.nummer} · {item.titel}</h1>

      {verwijderd && (
        <div className="melding melding-gevaar">
          <p><strong>Verwijderd</strong> op {tijd(item.verwijderdOp!)} door {item.verwijderdDoorNaam || "onbekend"}
            {item.verwijderReden && <>: {item.verwijderReden}</>}.</p>
          <p className="uitleg">Enkel verwerkers zien dit item nog. Nummer, historiek en bijlagen blijven bewaard.</p>
          {item.magVerwerken && (
            <ActieFormulier actie={verwijderingOngedaanActie} knop="Verwijdering ongedaan maken" className="formulier-rij">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="itemId" value={item.id} />
            </ActieFormulier>
          )}
        </div>
      )}
      {gearchiveerd && !verwijderd && (
        <div className="melding">
          <p><strong>Gearchiveerd</strong> op {tijd(item.gearchiveerdOp!)}
            {item.archiefAutomatisch
              ? <> (automatisch, na {instellingen.archiefNaDagen} dagen zonder activiteit)</>
              : <> door {item.gearchiveerdDoorNaam || "onbekend"}</>}.
            {" "}De status blijft {STATUS_NAMEN[item.status]?.toLowerCase()}; aanvullen kan pas na herstel.</p>
          {item.magVerwerken && (
            <ActieFormulier actie={herstelActie} knop="Herstellen uit archief" className="formulier-rij">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="itemId" value={item.id} />
            </ActieFormulier>
          )}
        </div>
      )}

      <dl className="kenmerken">
        <dt>Status</dt><dd><span className={`status status-${item.status}`}>{STATUS_NAMEN[item.status] ?? item.status}</span>
          {item.status === "verwerkt" && (
            <span className="uitleg"> · verwerkt naar: {koppelingen.length
              ? koppelingen.map((k) => k.bronType === "logboekitem" && k.bronId === item.id
                ? omschrijf({ type: k.doelType, id: k.doelId }) : omschrijf({ type: k.bronType, id: k.bronId })).join(", ")
              : "nog geen hoofdstuk gekoppeld"}</span>
          )}</dd>
        {item.vertrouwelijk && (
          <><dt>Zichtbaarheid</dt><dd><span className="badge badge-vertrouwelijk">Vertrouwelijk</span> enkel voor de invoerder en de preventieverantwoordelijken</dd></>
        )}
        <dt>Categorie</dt><dd>{categorieNaam(item.categorie, categorieen) || <span className="uitleg">Geen</span>}</dd>
        <dt>Ingevoerd</dt><dd>{tijd(item.aangemaaktOp)} door {item.auteur}</dd>
        {item.gewijzigdOp.getTime() !== item.aangemaaktOp.getTime() && (
          <><dt>Laatst gewijzigd</dt><dd>{tijd(item.gewijzigdOp)} door {item.gewijzigdDoorNaam}</dd></>
        )}
        <dt>Archief</dt>
        <dd>{gearchiveerd ? "Gearchiveerd" : <>Niet gearchiveerd <span className="uitleg">(automatisch na {instellingen.archiefNaDagen} dagen zonder activiteit; laatste activiteit {tijd(item.laatsteActiviteitOp)})</span></>}</dd>
      </dl>

      <h2>Tekst</h2>
      {item.tekst ? <p className="vrije-tekst">{item.tekst}</p> : <p className="uitleg">Geen tekst.</p>}

      <h2>Bijlagen</h2>
      {item.bijlagen.length === 0 ? <p className="uitleg">Geen bijlagen.</p> : (
        <ul className="bijlagen">
          {item.bijlagen.map((f) => (
            <li key={f.gebruikId}>
              <a href={`/bestanden/${f.bestandId}`}>{f.naam}</a>
              {(f.mimeType.startsWith("image/") || f.mimeType === "application/pdf") && (
                <> · <a href={`/bestanden/${f.bestandId}?weergave=tonen`} target="_blank" rel="noopener">tonen</a></>
              )}
              <span className="uitleg"> · {grootte(f.grootte)}</span>
              {item.magAanvullen && (
                <ActieFormulier actie={verwijderBijlageActie} knop="Loskoppelen" className="formulier-rij inline" gevaar>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="gebruikId" value={f.gebruikId} />
                </ActieFormulier>
              )}
            </li>
          ))}
        </ul>
      )}

      {verwijderd || gearchiveerd ? null : item.magAanvullen ? (
        <>
          <BijlagenToevoegen actie={voegBijlagenToeActie} bedrijfId={b} itemId={item.id}
            regels={{ maxGrootte: MAX_GROOTTE, extensies: TOEGELATEN_EXTENSIES }} />
          <h2>Aanvullen</h2>
          <LogboekBewerken actie={bewaarLogboekitem} bedrijfId={b} item={item} categorieen={categorieen} />
        </>
      ) : (
        <p className="melding">Dit item wordt verwerkt. Aanvullen kan enkel nog door een verwerker.</p>
      )}

      {item.magVerwerken && !verwijderd && !gearchiveerd && (
        <section className="vak vak-verwerking">
          <h2>Verwerking</h2>
          <p className="uitleg">
            Verwerkt betekent: beoordeeld en de vervolgstap is bepaald. Het betekent niet dat een gekoppelde actie uitgevoerd is.
            Bij Verwerkt noteert KIS automatisch naar welke hoofdstukken het item gekoppeld is.
          </p>
          <ActieFormulier actie={wijzigStatusActie} knop="Status wijzigen">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="itemId" value={item.id} />
            <label>Nieuwe status
              <select name="status" defaultValue={item.status === "nieuw" ? "in_verwerking" : item.status === "in_verwerking" ? "verwerkt" : "in_verwerking"}>
                {Object.entries(STATUS_NAMEN).filter(([code]) => code !== item.status).map(([code, naam]) => <option key={code} value={code}>{naam}</option>)}
              </select>
            </label>
            <label>Toelichting (optioneel)
              <textarea name="toelichting" rows={2} maxLength={1000} placeholder="Bv. gekozen vervolgstap of reden van heropenen" />
            </label>
          </ActieFormulier>
          <h3>Archiveren</h3>
          <p className="uitleg">Haalt het item uit de werklijst. Status en koppelingen blijven; het blijft doorzoekbaar en telt verder mee in de jaarcijfers.</p>
          <ActieFormulier actie={archiveerActie} knop="Archiveren" className="formulier-rij">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="itemId" value={item.id} />
            <input name="toelichting" maxLength={1000} placeholder="Reden (optioneel)" aria-label="Reden van archiveren" />
          </ActieFormulier>
        </section>
      )}

      <h2>Koppelingen</h2>
      {koppelingen.length === 0
        ? <p className="uitleg">Nog geen koppelingen. Koppelen aan een actie kan hieronder; meldingen en agenda volgen later.</p>
        : (
          <ul>
            {koppelingen.map((k) => {
              const ander = k.bronType === "logboekitem" && k.bronId === item.id
                ? omschrijf({ type: k.doelType, id: k.doelId }) : omschrijf({ type: k.bronType, id: k.bronId });
              return <li key={k.id}>{ander} <span className="uitleg">· sinds {tijd(k.gekoppeldOp)}</span></li>;
            })}
          </ul>
        )}

      <h2>Acties</h2>
      {actiesHier.length === 0 ? <p className="uitleg">Nog geen acties gekoppeld.</p> : (
        <table className="tabel">
          <thead><tr><th>Actie</th><th>Verantwoordelijke</th><th>Deadline</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {actiesHier.map((a) => (
              <tr key={a.koppelingId}>
                <td>{a.beperkt ? a.nummer : <Link href={`/gpp-jap/acties/${a.id}`}>{a.nummer} · {a.titel}</Link>}
                  {!a.beperkt && a.onvolledig && <> <span className="badge badge-onvolledig">Planning onvolledig</span></>}</td>
                <td>{a.verantwoordelijke ?? <span className="uitleg">—</span>}</td>
                <td><Deadline a={a} /></td>
                <td><ActieStatusLabel status={a.status} /></td>
                <td>{naarActie && (
                  <ActieFormulier actie={ontkoppelActieActie} knop="Ontkoppelen" className="formulier-rij inline" gevaar>
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="koppelingId" value={a.koppelingId} />
                  </ActieFormulier>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="uitleg">Deze gegevens komen rechtstreeks van de actie: wat in het GPP of JAP wijzigt, zie je hier meteen.</p>
      {naarActie && keuzes && (
        <section className="vak vak-verwerking">
          <h2>Naar een actie</h2>
          <p className="uitleg">Maak een nieuwe actie of koppel aan een bestaande (bv. als dezelfde trap al eerder gemeld werd). Een eerste koppeling sluit verdere niet uit. Een gearchiveerd item komt door een nieuwe koppeling terug uit het archief.
            Planningsgegevens zijn niet verplicht: de actie toont daarna wat nog ontbreekt.</p>
          <details open={actiesHier.length === 0}>
            <summary>Nieuwe actie maken uit dit item</summary>
            <ActieFormulier actie={actieUitLogboekActie} knop="Actie aanmaken en koppelen">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="itemId" value={item.id} />
              <ActieVelden keuzes={keuzes} metPlannen waarde={{ titel: item.titel, omschrijving: item.tekst, verantwoordelijkeId: null, deadline: null,
                prioriteit: null, eenheidId: null, domein: null, middelen: null }} />
              {item.bijlagen.length > 0 && !item.vertrouwelijk && (
                <label className="vinkje"><input type="checkbox" name="bijlagenMee" value="ja" defaultChecked /> Bijlagen van dit item ook bij de actie tonen (niet gekopieerd)</label>
              )}
              {item.vertrouwelijk && <p className="uitleg">Vertrouwelijk item: de bijlagen gaan niet mee naar de actie en de herkomst toont enkel het nummer aan wie vertrouwelijke gegevens niet mag zien.</p>}
            </ActieFormulier>
          </details>
          <details>
            <summary>Koppelen aan een bestaande actie</summary>
            <ActieFormulier actie={koppelAanActieActie} knop="Koppelen" className="formulier-rij">
              <input type="hidden" name="bedrijfId" value={b} />
              <input type="hidden" name="itemId" value={item.id} />
              <input name="actie" required placeholder="ACT-2026-0001" aria-label="Actienummer" />
              {item.bijlagen.length > 0 && !item.vertrouwelijk && <input type="hidden" name="bijlagenMee" value="ja" />}
            </ActieFormulier>
          </details>
        </section>
      )}

      {item.magVerwijderen && !verwijderd && (
        koppelingen.length > 0
          ? <p className="uitleg">Dit item is gekoppeld en kan daarom niet verwijderd worden. Archiveren kan wel.</p>
          : (
            <details className="verwijderen">
              <summary>Item verwijderen</summary>
              <p className="uitleg">
                Enkel voor items die per vergissing of dubbel werden ingevoerd. Het nummer, de historiek en de bijlagen blijven bewaard
                en het item telt mee in de jaarcijfers als verwijderd. Een verwerker kan het ongedaan maken.
              </p>
              <ActieFormulier actie={verwijderLogboekitemActie} knop="Verwijderen" className="formulier-rij" gevaar>
                <input type="hidden" name="bedrijfId" value={b} />
                <input type="hidden" name="itemId" value={item.id} />
                <input name="reden" maxLength={1000} placeholder="Reden (optioneel)" aria-label="Reden van verwijderen" />
              </ActieFormulier>
            </details>
          )
      )}

      <h2>Historiek</h2>
      <table className="tabel">
        <thead><tr><th>Wanneer</th><th>Wat</th><th>Door</th><th>Toelichting</th></tr></thead>
        <tbody>
          {(historiek?.gebeurtenissen ?? []).map((g) => (
            <tr key={g.id}>
              <td className="nowrap">{tijd(g.tijdstip)}</td>
              <td>{GEBEURTENIS_NAMEN[g.soort] ?? g.soort}{omschrijving(g, omschrijf) && <span className="uitleg"> · {omschrijving(g, omschrijf)}</span>}</td>
              <td>{g.door ? g.doorNaam : "KIS (automatisch)"}</td>
              <td>{g.toelichting}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="uitleg">De historiek toont wat er met dit item gebeurde, niet de inhoud van wijzigingen. Die staat in het technisch activiteitenlog voor admins.</p>
    </>
  );
}
