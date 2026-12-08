import { redirect } from "next/navigation";
import { ActieFormulier } from "@/components/ActieFormulier";
import { meldAan } from "@/app/acties";
import { leesSessie } from "@/kern/sessie";

export default async function Inloggen() {
  if (await leesSessie()) redirect("/kies-bedrijf");
  return (
    <section className="aanmeldvak">
      <h1>Aanmelden</h1>
      <ActieFormulier actie={meldAan} knop="Aanmelden">
        <label>E-mailadres<input name="email" type="email" autoComplete="username" required /></label>
        <label>Wachtwoord<input name="wachtwoord" type="password" autoComplete="current-password" required /></label>
      </ActieFormulier>
      <p className="uitleg">Nog geen account? Een beheerder van je bedrijf maakt het voor je aan.</p>
    </section>
  );
}
