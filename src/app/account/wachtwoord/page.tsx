import { ActieFormulier } from "@/components/ActieFormulier";
import { wijzigWachtwoord } from "@/app/acties";
import { huidigeGebruiker } from "@/kern/sessie";
import { MIN_WACHTWOORD } from "@/kern/auth";

export default async function Wachtwoord() {
  const g = await huidigeGebruiker({ wachtwoordpagina: true });
  return (
    <section className="aanmeldvak">
      <h1>Wachtwoord wijzigen</h1>
      {g.wachtwoordWijzigen && (
        <p className="melding">Je meldt je voor het eerst aan met een tijdelijk wachtwoord. Kies eerst een eigen wachtwoord.</p>
      )}
      <ActieFormulier actie={wijzigWachtwoord} knop="Wachtwoord bewaren">
        <label>Huidig (of tijdelijk) wachtwoord<input name="huidig" type="password" autoComplete="current-password" required /></label>
        <label>Nieuw wachtwoord (minstens {MIN_WACHTWOORD} tekens)<input name="nieuw" type="password" autoComplete="new-password" minLength={MIN_WACHTWOORD} required /></label>
        <label>Herhaal nieuw wachtwoord<input name="herhaal" type="password" autoComplete="new-password" minLength={MIN_WACHTWOORD} required /></label>
      </ActieFormulier>
    </section>
  );
}
