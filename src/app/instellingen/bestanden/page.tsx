import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { laadOp, verwijderBestandActie, wisselTestgebruik } from "@/app/acties";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { gebruikenVan, lijstBestanden, MAX_GROOTTE, TOEGELATEN_EXTENSIES } from "@/kern/bestanden";

const grootte = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const tijd = (d: Date) => d.toLocaleString("nl-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "short" });

/**
 * TESTPAGINA voor de bestandsopslag (stap 2). Geen eindproduct: bestanden
 * worden vanaf stap 3 opgeladen bij logboekitems, dossiers en documenten.
 */
export default async function BestandenTest() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "bedrijf.instellingen")) {
    return <GeenToegangMelding tekst="Deze testpagina is enkel voor een bedrijfsadmin of een gemachtigde consultant." />;
  }
  const bestanden = await lijstBestanden(ctx, { metVerwijderd: true });
  const gebruiken = await gebruikenVan(ctx, bestanden.map((b) => b.id));
  const testgebruik = new Map(gebruiken.filter((g) => g.eigenaarType === "test").map((g) => [g.bestandId, g.id]));
  const b = ctx.bedrijf.id;

  return (
    <>
      <h1>Bestandsopslag (testpagina)</h1>
      <p className="melding">
        Dit is een testpagina om de bestandsopslag te proberen. Het is geen eindfunctie: vanaf het logboek
        (stap 3) laad je bestanden op bij een item, dossier of document.
      </p>
      <p className="uitleg">
        Bestanden zijn privé en enkel te openen via KIS, door iemand met toegang tot {ctx.bedrijf.naam}.
        Verwijderen markeert enkel; de inhoud blijft bewaard. Een bestand dat nog gebruikt wordt, kan niet
        verwijderd worden.
      </p>

      <h2>Bestand opladen</h2>
      <ActieFormulier actie={laadOp} knop="Opladen">
        <input type="hidden" name="bedrijfId" value={b} />
        <label>Bestand
          <input type="file" name="bestand" required accept={TOEGELATEN_EXTENSIES.map((e) => `.${e}`).join(",")} />
        </label>
        <p className="uitleg">Maximaal {MAX_GROOTTE / 1024 / 1024} MB. Toegelaten: {TOEGELATEN_EXTENSIES.join(", ")}.</p>
      </ActieFormulier>

      <h2>Bestanden van dit bedrijf</h2>
      {bestanden.length === 0 ? <p className="melding">Nog geen bestanden.</p> : (
        <table className="tabel">
          <thead><tr><th>Naam</th><th>Grootte</th><th>Opgeladen</th><th>In gebruik</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {bestanden.map((f) => (
              <tr key={f.id}>
                <td>
                  <a href={`/bestanden/${f.id}`}>{f.naam}</a>
                  {(f.mimeType.startsWith("image/") || f.mimeType === "application/pdf") && (
                    <> · <a href={`/bestanden/${f.id}?weergave=tonen`} target="_blank" rel="noopener">tonen</a></>
                  )}
                </td>
                <td>{grootte(f.grootte)}</td>
                <td>{tijd(f.opgeladenOp)}<br /><span className="uitleg">{f.opgeladenDoorNaam}</span></td>
                <td>{f.inGebruik}</td>
                <td>{f.verwijderdOp ? `Verwijderd ${tijd(f.verwijderdOp)}` : "Actief"}</td>
                <td>
                  {!f.verwijderdOp && (
                    <>
                      <ActieFormulier actie={wisselTestgebruik} knop={testgebruik.has(f.id) ? "Testgebruik stoppen" : "Testgebruik starten"} className="formulier-rij">
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="bestandId" value={f.id} />
                        <input type="hidden" name="gebruikId" value={testgebruik.get(f.id) ?? ""} />
                      </ActieFormulier>
                      <ActieFormulier actie={verwijderBestandActie} knop="Verwijderen" className="formulier-rij" gevaar>
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="bestandId" value={f.id} />
                      </ActieFormulier>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="uitleg">
        Met &ldquo;Testgebruik&rdquo; doe je alsof een dossier het bestand gebruikt. Zo kan je nagaan dat verwijderen dan geweigerd wordt.
      </p>
    </>
  );
}
