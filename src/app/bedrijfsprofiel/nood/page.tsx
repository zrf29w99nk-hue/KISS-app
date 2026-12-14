import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { bewaarNoodgegevensActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ProfielTabs, RollenPerPlaats } from "@/components/Profiel";

type Nood = { noodVerzamelplaats: string | null; noodEhbo: string | null; noodNummers: string | null };

function NoodGegevens({ n }: { n: Nood }) {
  const leeg = <span className="uitleg">Niet ingevuld</span>;
  return (
    <dl className="kenmerken">
      <dt>Verzamelplaats</dt><dd className="vrije-tekst">{n.noodVerzamelplaats || leeg}</dd>
      <dt>EHBO (koffer, lokaal)</dt><dd className="vrije-tekst">{n.noodEhbo || leeg}</dd>
      <dt>Belangrijke nummers</dt><dd className="vrije-tekst">{n.noodNummers || leeg}</dd>
    </dl>
  );
}

function NoodFormulier({ bedrijfId, eenheidId, n }: { bedrijfId: string; eenheidId?: string; n: Nood }) {
  return (
    <details>
      <summary>Noodgegevens wijzigen</summary>
      <ActieFormulier actie={bewaarNoodgegevensActie} knop="Bewaren">
        <input type="hidden" name="bedrijfId" value={bedrijfId} />
        {eenheidId && <input type="hidden" name="eenheidId" value={eenheidId} />}
        <label>Verzamelplaats<textarea name="verzamelplaats" rows={2} maxLength={1000} defaultValue={n.noodVerzamelplaats ?? ""} /></label>
        <label>EHBO: waar ligt de koffer of het lokaal?<textarea name="ehbo" rows={2} maxLength={1000} defaultValue={n.noodEhbo ?? ""} /></label>
        <label>Belangrijke nummers<textarea name="nummers" rows={3} maxLength={2000} defaultValue={n.noodNummers ?? ""}
          placeholder={"Bv. intern noodnummer, onthaal, technische dienst"} /></label>
      </ActieFormulier>
    </details>
  );
}

/** Noodorganisatie: noodrollen per vestiging (bestaande toewijzingen) en praktische noodgegevens. */
export default async function Noodorganisatie() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const p = await leesProfiel(ctx);
  const beheer = magProfielWijzigen(ctx);
  const b = ctx.bedrijf.id;
  const vestigingen = p.eenheden.filter((e) => e.soort === "vestiging" && !e.opgehevenOp).sort((a, z) => a.naam.localeCompare(z.naam, "nl"));

  return (
    <>
      <h1>Noodorganisatie</h1>
      <ProfielTabs actief="nood" />
      <p className="uitleg">
        Wie helpt bij eerste hulp, brand en evacuatie, en de praktische noodgegevens per plaats. KIS toont wat ingevuld is en
        beoordeelt niet of het aantal of de opleiding van hulpverleners volstaat (te valideren door de preventieadviseur).
        Het noodnummer 112 en andere hulpdiensten vul je zelf in waar nuttig.
      </p>

      <h2>Noodrollen</h2>
      <p className="uitleg">
        Dezelfde rollen als bij &quot;Personen en rollen&quot;. Toekennen of beëindigen doe je op de pagina van de{" "}
        <Link href="/bedrijfsprofiel/personen">persoon</Link>.
      </p>
      <RollenPerPlaats groep="nood" toewijzingen={p.toewijzingen} eenheden={p.eenheden} />

      <h2>Praktische noodgegevens</h2>
      <section className="vak" style={{ marginBottom: "1rem" }}>
        <h3 style={{ marginTop: 0 }}>Heel het bedrijf</h3>
        <NoodGegevens n={p.bedrijf} />
        {beheer && <NoodFormulier bedrijfId={b} n={p.bedrijf} />}
      </section>
      {vestigingen.map((v) => (
        <section key={v.id} className="vak" style={{ marginBottom: "1rem" }}>
          <h3 style={{ marginTop: 0 }}>{v.naam} <span className="badge">Vestiging</span></h3>
          <NoodGegevens n={v} />
          {beheer && <NoodFormulier bedrijfId={b} eenheidId={v.id} n={v} />}
        </section>
      ))}
      {vestigingen.length === 0 && (
        <p className="uitleg">Geen vestigingen. Heeft het bedrijf meerdere locaties? Voeg ze toe bij <Link href="/bedrijfsprofiel/eenheden">Vestigingen en afdelingen</Link>.</p>
      )}
    </>
  );
}
