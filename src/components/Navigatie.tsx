import Link from "next/link";
import { MODULES, statusLabel } from "@/modules/registry";

export function Navigatie() {
  const fase1 = MODULES.filter((m) => m.fase === 1);
  const fase2 = MODULES.filter((m) => m.fase === 2);
  return (
    <nav className="nav" aria-label="Hoofdstukken">
      <Link href="/" className="nav-item">Beginscherm</Link>
      <p className="nav-kop">Hoofdstukken</p>
      {fase1.map((m) => (
        <Link key={m.slug} href={`/${m.slug}`} className="nav-item">
          {m.naam}
          {m.status !== "beschikbaar" && <span className="badge">{statusLabel(m.status)}</span>}
        </Link>
      ))}
      <p className="nav-kop">Later beschikbaar</p>
      {fase2.map((m) => (
        <Link key={m.slug} href={`/${m.slug}`} className="nav-item nav-later">
          {m.naam}
        </Link>
      ))}
    </nav>
  );
}
