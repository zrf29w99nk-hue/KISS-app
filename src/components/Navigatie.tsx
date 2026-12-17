import Link from "next/link";
import { MODULES, statusLabel } from "@/modules/registry";
import { leesActiefBedrijf, leesSessie } from "@/kern/sessie";
import { zichtbareModules } from "@/kern/toegang";
import { heeftRecht } from "@/kern/rechten";

/**
 * Navigatie. Toont enkel wat bruikbaar is; de echte controle gebeurt telkens
 * opnieuw op de server bij het openen van een pagina.
 */
export async function Navigatie() {
  const g = await leesSessie();
  if (!g) return <nav className="nav" aria-label="Hoofdstukken" />;
  const ctx = await leesActiefBedrijf();
  const modules = ctx ? await zichtbareModules(ctx) : new Set<string>();
  const fase1 = MODULES.filter((m) => m.fase === 1 && modules.has(m.slug));
  const fase2 = MODULES.filter((m) => m.fase === 2);
  return (
    <nav className="nav" aria-label="Hoofdstukken">
      {ctx && (
        <>
          <Link href="/" className="nav-item">Beginscherm</Link>
          <Link href="/taken" className="nav-item">Mijn taken</Link>
          <p className="nav-kop">Hoofdstukken</p>
          {fase1.map((m) => (
            <Link key={m.slug} href={`/${m.slug}`} className="nav-item">
              {m.naam}
              {m.status !== "beschikbaar" && <span className="badge">{statusLabel(m.status)}</span>}
            </Link>
          ))}
          <p className="nav-kop">Later beschikbaar</p>
          {fase2.map((m) => (
            <span key={m.slug} className="nav-item nav-later">{m.naam}</span>
          ))}
          {heeftRecht(ctx, "bedrijf.instellingen") && (
            <>
              <p className="nav-kop">Beheer</p>
              <Link href="/instellingen" className="nav-item">Bedrijfsinstellingen</Link>
              {heeftRecht(ctx, "bedrijf.activiteitenlog") && (
                <Link href="/instellingen/activiteitenlog" className="nav-item">Activiteitenlog</Link>
              )}
              <Link href="/instellingen/bestanden" className="nav-item">
                Bestandsopslag<span className="badge">Test</span>
              </Link>
            </>
          )}
        </>
      )}
      {g.kisBeheerder && (
        <>
          <p className="nav-kop">KIS-beheer</p>
          <Link href="/beheer" className="nav-item">Bedrijven en abonnementen</Link>
          <Link href="/beheer/checklijst" className="nav-item">Checklijst compliance audit</Link>
        </>
      )}
    </nav>
  );
}
