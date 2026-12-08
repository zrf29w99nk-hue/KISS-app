import Link from "next/link";
import { notFound } from "next/navigation";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { categorieNaam, haalLogboekitem, STATUS_NAMEN } from "@/kern/logboek";
import { MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";
import { bewaarLogboekitem, verwijderBijlageActie, voegBijlagenToeActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { BijlagenToevoegen, LogboekBewerken } from "@/components/LogboekFormulieren";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";

const grootte = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function LogboekDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "logboek.invoeren")) return <GeenToegangMelding tekst="Je hebt geen toegang tot het logboek." />;
  // Bestaat niet in dit bedrijf of niet zichtbaar voor jou: in beide gevallen "niet gevonden".
  const item = await haalLogboekitem(ctx, id);
  if (!item) notFound();
  const b = ctx.bedrijf.id;

  return (
    <>
      <p><Link href="/logboek">← Logboek</Link></p>
      <h1>{item.nummer} · {item.titel}</h1>

      <dl className="kenmerken">
        <dt>Status</dt><dd><span className={`status status-${item.status}`}>{STATUS_NAMEN[item.status] ?? item.status}</span></dd>
        {item.vertrouwelijk && (
          <><dt>Zichtbaarheid</dt><dd><span className="badge badge-vertrouwelijk">Vertrouwelijk</span> enkel voor de invoerder en de preventieverantwoordelijken</dd></>
        )}
        <dt>Categorie</dt><dd>{categorieNaam(item.categorie) || <span className="uitleg">Geen</span>}</dd>
        <dt>Ingevoerd</dt><dd>{tijd(item.aangemaaktOp)} door {item.auteur}</dd>
        {item.gewijzigdOp.getTime() !== item.aangemaaktOp.getTime() && (
          <><dt>Laatst gewijzigd</dt><dd>{tijd(item.gewijzigdOp)} door {item.gewijzigdDoorNaam}</dd></>
        )}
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

      {item.magAanvullen ? (
        <>
          <BijlagenToevoegen actie={voegBijlagenToeActie} bedrijfId={b} itemId={item.id}
            regels={{ maxGrootte: MAX_GROOTTE, extensies: TOEGELATEN_EXTENSIES }} />
          <h2>Aanvullen</h2>
          <LogboekBewerken actie={bewaarLogboekitem} bedrijfId={b} item={item} />
        </>
      ) : (
        <p className="melding">Dit item wordt verwerkt. Aanvullen kan enkel nog door een verwerker.</p>
      )}

      <p className="uitleg">
        Verwerken, koppelen aan andere hoofdstukken en archiveren komen in een volgende stap.
        Elke wijziging wordt bewaard in het technisch activiteitenlog.
      </p>
    </>
  );
}
