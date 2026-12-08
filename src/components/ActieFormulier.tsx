"use client";

import { useActionState } from "react";
import type { ActieStaat } from "@/app/acties";

/**
 * Formulier dat een serveractie uitvoert en het resultaat toont.
 * De server controleert alles opnieuw; dit formulier is enkel de invoer.
 */
export function ActieFormulier({
  actie, knop, children, className, gevaar,
}: {
  actie: (staat: ActieStaat | null, fd: FormData) => Promise<ActieStaat>;
  knop: string;
  children?: React.ReactNode;
  className?: string;
  gevaar?: boolean;
}) {
  const [staat, verstuur, bezig] = useActionState(actie, null);
  return (
    <form action={verstuur} className={className ?? "formulier"}>
      {children}
      <button type="submit" disabled={bezig} className={gevaar ? "knop knop-gevaar" : "knop"}>
        {bezig ? "Even geduld…" : knop}
      </button>
      {staat?.fout && <p className="fout" role="alert">{staat.fout}</p>}
      {staat?.ok && <p className="ok" role="status">{staat.ok}</p>}
      {staat?.nieuwAccount && (
        <div className="wachtwoordvak" role="status">
          <p><strong>Tijdelijk wachtwoord voor {staat.nieuwAccount.email}:</strong></p>
          <p><code>{staat.nieuwAccount.wachtwoord}</code></p>
          <p>Geef dit veilig door (bij voorkeur niet in dezelfde e-mail als het e-mailadres). Het wordt
            niet opnieuw getoond. Bij de eerste aanmelding moet de persoon een eigen wachtwoord kiezen.</p>
        </div>
      )}
    </form>
  );
}
