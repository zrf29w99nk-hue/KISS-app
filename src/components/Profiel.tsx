import Link from "next/link";

/** Navigatie binnen het bedrijfsprofiel. */
export function ProfielTabs({ actief }: { actief: "overzicht" | "eenheden" | "personen" }) {
  const tab = (sleutel: typeof actief, href: string, naam: string) =>
    actief === sleutel ? <strong>{naam}</strong> : <Link href={href}>{naam}</Link>;
  return (
    <p className="profieltabs">
      {tab("overzicht", "/bedrijfsprofiel", "Overzicht")} · {tab("eenheden", "/bedrijfsprofiel/eenheden", "Vestigingen en afdelingen")}
      {" · "}{tab("personen", "/bedrijfsprofiel/personen", "Personen en rollen")}
    </p>
  );
}

/** Datum JJJJ-MM-DD als DD/MM/JJJJ. */
export function datumNl(d: string | null): string {
  if (!d) return "";
  const [j, m, dag] = d.split("-");
  return `${dag}/${m}/${j}`;
}

export function adres(a: { adresStraat: string | null; adresPostcode: string | null; adresGemeente: string | null; adresLand?: string | null }) {
  return [a.adresStraat, [a.adresPostcode, a.adresGemeente].filter(Boolean).join(" "), a.adresLand].filter(Boolean).join(", ");
}
