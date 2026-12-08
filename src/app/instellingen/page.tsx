import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import Link from "next/link";
import { bewaarRol, intrekken, voegToegangToe } from "@/app/acties";
import { actiefBedrijf } from "@/kern/sessie";
import { actieveModules, lijstToegang } from "@/kern/toegang";
import { heeftRecht, isRol, ROL_NAMEN, ROL_UITLEG, ROLLEN } from "@/kern/rechten";
import { MODULES } from "@/modules/registry";

function RolKeuze({ waarde }: { waarde?: string }) {
  return (
    <select name="rol" defaultValue={waarde ?? "gebruiker"} aria-label="Rol">
      {ROLLEN.map((r) => <option key={r} value={r}>{ROL_NAMEN[r]}</option>)}
    </select>
  );
}

const datum = (d: Date) => d.toLocaleDateString("nl-BE", { day: "2-digit", month: "2-digit", year: "numeric" });

export default async function Instellingen() {
  const ctx = await actiefBedrijf();
  // Rechtencontrole op de server: ook een rechtstreekse link geeft geen toegang.
  if (!heeftRecht(ctx.rol, "bedrijf.instellingen")) {
    return <GeenToegangMelding tekst="Enkel een bedrijfsadmin of een gemachtigde consultant kan de bedrijfsinstellingen openen." />;
  }
  const [toegangen, modules] = await Promise.all([lijstToegang(ctx), actieveModules(ctx)]);
  const b = ctx.bedrijf.id;

  return (
    <>
      <h1>Bedrijfsinstellingen</h1>
      <p className="uitleg">Voor {ctx.bedrijf.naam}.</p>

      <h2>Bedrijfsgegevens</h2>
      <p>
        Naam, ondernemingsnummer, NACE-codes, vestigingen, afdelingen, personen en rollen beheer je in het{" "}
        <Link href="/bedrijfsprofiel">bedrijfsprofiel</Link>. De categorieën van het logboek staan bij de{" "}
        <Link href="/logboek/instellingen">instellingen van het logboek</Link>.
      </p>

      <h2>Gebruikers en toegang</h2>
      <table className="tabel">
        <thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th>Sinds</th><th></th></tr></thead>
        <tbody>
          {toegangen.map((t) => (
            <tr key={t.id}>
              <td>{t.naam}{t.gebruikerId === ctx.gebruiker.id && " (jij)"}</td>
              <td>{t.email}</td>
              <td>
                <ActieFormulier actie={bewaarRol} knop="Wijzig" className="formulier-rij">
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="toegangId" value={t.id} />
                  <RolKeuze waarde={t.rol} />
                </ActieFormulier>
              </td>
              <td>{datum(t.toegekendOp)}</td>
              <td>
                <ActieFormulier actie={intrekken} knop="Toegang intrekken" className="formulier-rij" gevaar>
                  <input type="hidden" name="bedrijfId" value={b} />
                  <input type="hidden" name="toegangId" value={t.id} />
                </ActieFormulier>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Iemand toegang geven</h3>
      <p className="uitleg">
        Bestaat er al een account met dit e-mailadres (bijvoorbeeld een consultant), dan krijgt dat account toegang.
        Anders maakt KIS een nieuw account met een tijdelijk wachtwoord.
      </p>
      <ActieFormulier actie={voegToegangToe} knop="Toegang geven">
        <input type="hidden" name="bedrijfId" value={b} />
        <label>E-mailadres<input name="email" type="email" required /></label>
        <label>Naam (enkel nodig voor een nieuw account)<input name="naam" maxLength={200} /></label>
        <label>Rol<RolKeuze /></label>
      </ActieFormulier>
      <ul className="uitleg">
        {ROLLEN.map((r) => <li key={r}><strong>{ROL_NAMEN[r]}</strong>: {ROL_UITLEG[r]}</li>)}
      </ul>

      <h2>Modules in het abonnement</h2>
      <p className="uitleg">Het abonnement wordt ingesteld door KIS. Wat iemand binnen een module mag, hangt af van de rol.</p>
      <table className="tabel">
        <thead><tr><th>Module</th><th>Fase</th><th>Beschikbaar</th></tr></thead>
        <tbody>
          {MODULES.filter((m) => m.fase === 1).map((m) => (
            <tr key={m.slug}><td>{m.naam}</td><td>{m.fase}</td><td>{m.basis ? "Ja (basis)" : modules.has(m.slug) ? "Ja" : "Nee"}</td></tr>
          ))}
        </tbody>
      </table>
      {toegangen.some((t) => !isRol(t.rol)) && <p className="fout">Onbekende rol gevonden; contacteer KIS.</p>}
    </>
  );
}
