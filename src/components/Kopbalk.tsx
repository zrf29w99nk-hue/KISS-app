import Link from "next/link";
import { meldAf } from "@/app/acties";
import { leesActiefBedrijf, leesSessie } from "@/kern/sessie";
import { ROL_NAMEN } from "@/kern/rechten";

/** Toont altijd in welk bedrijf je werkt, met wie je bent aangemeld. */
export async function Kopbalk() {
  const g = await leesSessie();
  if (!g) return <span className="actief-bedrijf">Niet aangemeld</span>;
  const ctx = await leesActiefBedrijf();
  return (
    <div className="actief-bedrijf">
      {ctx ? (
        <span className="bedrijfslabel" data-testid="actief-bedrijf">
          {ctx.bedrijf.logoBestandId && (
            // eslint-disable-next-line @next/next/no-img-element -- beveiligd bestand via KIS, geen publieke afbeelding
            <img src={`/bestanden/${ctx.bedrijf.logoBestandId}?weergave=tonen`} alt="" className="bedrijfslogo" />
          )}
          Actief bedrijf: <strong>{ctx.bedrijf.naam}</strong> <span className="rol">({ROL_NAMEN[ctx.rol]})</span>
        </span>
      ) : (
        <span className="bedrijfslabel">Geen bedrijf gekozen</span>
      )}
      <Link href="/kies-bedrijf" className="koplink">Wissel</Link>
      <span className="gebruiker">{g.naam}</span>
      <Link href="/account/wachtwoord" className="koplink">Wachtwoord</Link>
      <form action={meldAf}><button className="koplink knop-link" type="submit">Afmelden</button></form>
    </div>
  );
}
