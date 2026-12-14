import Link from "next/link";
import { PERSOON_ROLLEN, rolNaam, type RolGroep } from "@/kern/profiel-regels";
import { eenheidPad, type Toewijzing } from "@/kern/bedrijfsprofiel";

/** Navigatie binnen het bedrijfsprofiel. */
const TABS = [
  ["overzicht", "/bedrijfsprofiel", "Overzicht"],
  ["eenheden", "/bedrijfsprofiel/eenheden", "Vestigingen en afdelingen"],
  ["personen", "/bedrijfsprofiel/personen", "Personen en rollen"],
  ["organigram", "/bedrijfsprofiel/organigram", "Organigram"],
  ["preventie", "/bedrijfsprofiel/preventie", "Preventieorganisatie"],
  ["nood", "/bedrijfsprofiel/nood", "Noodorganisatie"],
  ["huisstijl", "/bedrijfsprofiel/huisstijl", "Logo en huisstijl"],
] as const;

export function ProfielTabs({ actief }: { actief: (typeof TABS)[number][0] }) {
  return (
    <p className="profieltabs">
      {TABS.map(([sleutel, href, naam], i) => (
        <span key={sleutel}>{i > 0 && " · "}{actief === sleutel ? <strong>{naam}</strong> : <Link href={href}>{naam}</Link>}</span>
      ))}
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

/**
 * Stap 7: lopende roltoewijzingen van één groep (preventie of nood), per
 * vestiging. Dezelfde toewijzingen als in "Wie doet wat" en bij de persoon:
 * geen kopie, geen nieuwe invoer. KIS oordeelt niet of iets "in orde" is.
 */
export function RollenPerPlaats({ groep, toewijzingen, eenheden }: {
  groep: RolGroep;
  toewijzingen: Toewijzing[];
  eenheden: { id: string; naam: string; soort: string; bovenliggendeId: string | null; opgehevenOp: Date | null }[];
}) {
  const rollen = PERSOON_ROLLEN.filter((r) => r.groep === groep);
  const rijen = toewijzingen.filter((t) => rollen.some((r) => r.code === t.rol));
  // Vestiging van een toewijzing: de eenheid zelf of de bovenste vestiging erboven.
  const vestigingVan = (eenheidId: string | null): string | null => {
    let e = eenheden.find((x) => x.id === eenheidId);
    for (let i = 0; e && i < 20; i++) {
      if (e.soort === "vestiging") return e.id;
      e = eenheden.find((x) => x.id === e!.bovenliggendeId);
    }
    return null;
  };
  const vestigingen = eenheden.filter((e) => e.soort === "vestiging" && !e.opgehevenOp).sort((a, z) => a.naam.localeCompare(z.naam, "nl"));
  const plaatsen: { id: string | null; naam: string }[] = [{ id: null, naam: "Heel het bedrijf (of zonder vestiging)" },
    ...vestigingen.map((v) => ({ id: v.id, naam: v.naam }))];
  const volgorde = (rol: string) => rollen.findIndex((r) => r.code === rol);
  return (
    <>
      {plaatsen.map((pl) => {
        const hier = rijen.filter((t) => vestigingVan(t.eenheidId) === pl.id).sort((a, z) => volgorde(a.rol) - volgorde(z.rol));
        return (
          <section key={pl.id ?? "bedrijf"}>
            <h3>{pl.naam}</h3>
            {hier.length === 0 ? <p className="uitleg">Geen toewijzing.</p> : (
              <table className="tabel">
                <thead><tr><th>Rol</th><th>Persoon</th><th>Voor</th><th>Sinds</th></tr></thead>
                <tbody>
                  {hier.map((t) => (
                    <tr key={t.id}>
                      <td>{rolNaam(t.rol, t.omschrijving)}</td>
                      <td><Link href={`/bedrijfsprofiel/personen/${t.persoonId}`}>{t.persoonNaam}</Link></td>
                      <td>{t.eenheidId ? eenheidPad(t.eenheidId, eenheden) : <span className="uitleg">Heel het bedrijf</span>}</td>
                      <td className="nowrap">{datumNl(t.van)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
    </>
  );
}
