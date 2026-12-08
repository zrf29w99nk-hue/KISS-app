import Link from "next/link";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { bewaarModule, nieuwBedrijf } from "@/app/acties";
import { huidigeGebruiker } from "@/kern/sessie";
import { alleBedrijven, GeenToegang, modulesVanBedrijf } from "@/kern/toegang";
import { leesAccountlog } from "@/kern/activiteitenlog";
import { LogTabel } from "@/components/LogTabel";

export default async function Beheer({ searchParams }: { searchParams: Promise<{ bedrijf?: string }> }) {
  const g = await huidigeGebruiker();
  let bedrijven;
  try {
    bedrijven = await alleBedrijven(g.id);
  } catch (e) {
    if (e instanceof GeenToegang) return <GeenToegangMelding tekst="Enkel een KIS-beheerder kan deze pagina openen." />;
    throw e;
  }
  const { bedrijf: gekozenId } = await searchParams;
  const gekozen = bedrijven.find((b) => b.id === gekozenId);
  const modules = gekozen ? await modulesVanBedrijf(g.id, gekozen.id) : [];
  const accountlog = await leesAccountlog(g.id);

  return (
    <>
      <h1>KIS-beheer: bedrijven en abonnementen</h1>
      <p className="uitleg">
        Als KIS-beheerder maak je bedrijven aan en stel je hun modules in. Dit geeft je zelf geen toegang tot
        de gegevens van een bedrijf: daarvoor heb je een expliciete toegang nodig.
      </p>
      <table className="tabel">
        <thead><tr><th>Bedrijf</th><th>Actieve gebruikers</th><th>Aangemaakt</th><th></th></tr></thead>
        <tbody>
          {bedrijven.map((b) => (
            <tr key={b.id}>
              <td>{b.naam}</td><td>{b.gebruikers}</td>
              <td>{b.aangemaaktOp.toLocaleDateString("nl-BE")}</td>
              <td><Link href={`/beheer?bedrijf=${b.id}`}>Modules</Link></td>
            </tr>
          ))}
        </tbody>
      </table>

      {gekozen && (
        <>
          <h2>Modules van {gekozen.naam}</h2>
          <table className="tabel">
            <thead><tr><th>Module</th><th>Fase</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {modules.map((m) => (
                <tr key={m.slug}>
                  <td>{m.naam}</td><td>{m.fase}</td>
                  <td>{m.basis ? "Altijd aan (basis)" : m.actief ? "Aan" : "Uit"}</td>
                  <td>
                    {!m.basis && (
                      <ActieFormulier actie={bewaarModule} knop={m.actief ? "Zet uit" : "Zet aan"} className="formulier-rij">
                        <input type="hidden" name="bedrijfId" value={gekozen.id} />
                        <input type="hidden" name="module" value={m.slug} />
                        <input type="hidden" name="actief" value={m.actief ? "uit" : "aan"} />
                      </ActieFormulier>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>Nieuw bedrijf</h2>
      <ActieFormulier actie={nieuwBedrijf} knop="Bedrijf aanmaken">
        <label>Bedrijfsnaam<input name="bedrijfsnaam" required maxLength={200} /></label>
        <label>E-mailadres eerste beheerder<input name="email" type="email" required /></label>
        <label>Naam eerste beheerder (enkel voor een nieuw account)<input name="naam" maxLength={200} /></label>
        <label>Rol
          <select name="rol" defaultValue="bedrijfsadmin">
            <option value="bedrijfsadmin">Bedrijfsadmin</option>
            <option value="consultant">Consultant (met beheerrecht)</option>
          </select>
        </label>
      </ActieFormulier>

      <h2>Activiteitenlog accounts</h2>
      <p className="uitleg">
        Wijzigingen aan accounts (aangemaakt, wachtwoord gewijzigd, ...). Wijzigingen binnen een bedrijf staan in
        het activiteitenlog van dat bedrijf, enkel zichtbaar voor de beheerders van dat bedrijf. Laatste 100.
      </p>
      <LogTabel rijen={accountlog.rijen} context={accountlog.context} />
    </>
  );
}
