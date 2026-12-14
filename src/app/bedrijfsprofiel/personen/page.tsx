import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { koppelbareAccounts, leesProfiel, magProfielWijzigen } from "@/kern/bedrijfsprofiel";
import { rolNaam } from "@/kern/profiel-regels";
import { maakPersoonActie } from "@/app/acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { ProfielTabs } from "@/components/Profiel";
import { PersoonVelden } from "./velden";

/** Personen van het bedrijf, met hun lopende rollen. */
export default async function Personen() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "bedrijfsprofiel.lezen")) return <GeenToegangMelding />;
  const beheer = magProfielWijzigen(ctx);
  const [p, accounts] = await Promise.all([leesProfiel(ctx), beheer ? koppelbareAccounts(ctx) : Promise.resolve([])]);
  const actief = p.personen.filter((x) => !x.inactiefOp);
  const inactief = p.personen.filter((x) => x.inactiefOp);
  const naamVan = (pid: string | null) => {
    const q = pid ? p.personen.find((y) => y.id === pid) : undefined;
    return q ? `${q.voornaam} ${q.achternaam}` : "";
  };
  const gekoppeld = new Set(actief.map((x) => x.gebruikerId).filter(Boolean));

  return (
    <>
      <h1>Personen en rollen</h1>
      <ProfielTabs actief="personen" />
      <p className="uitleg">
        Elke persoon wordt één keer ingevoerd, met of zonder gebruikersaccount in KIS. Rollen ken je toe op de pagina van de persoon.
        Bewaar hier enkel werkgegevens; geen rijksregisternummer, geboortedatum of privéadres.
      </p>
      {actief.length === 0 ? <p className="melding">Nog geen personen.</p> : (
        <table className="tabel">
          <thead><tr><th>Naam</th><th>Functie</th><th>Rapporteert aan</th><th>Lopende rollen</th><th>Contact</th></tr></thead>
          <tbody>
            {actief.map((x) => (
              <tr key={x.id}>
                <td><Link href={`/bedrijfsprofiel/personen/${x.id}`}>{x.voornaam} {x.achternaam}</Link>
                  {x.gebruikerId && <> <span className="badge">KIS-account</span></>}</td>
                <td>{x.functie}</td>
                <td>{naamVan(x.rapporteertAanId)}</td>
                <td>{p.toewijzingen.filter((t) => t.persoonId === x.id).map((t) => rolNaam(t.rol, t.omschrijving)).join(", ")}</td>
                <td>{[x.email, x.telefoon].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {beheer && (
        <details>
          <summary>Persoon toevoegen</summary>
          <ActieFormulier actie={maakPersoonActie} knop="Toevoegen">
            <input type="hidden" name="bedrijfId" value={ctx.bedrijf.id} />
            <PersoonVelden accounts={accounts.filter((a) => !gekoppeld.has(a.id))} leidinggevenden={actief} />
          </ActieFormulier>
        </details>
      )}

      {inactief.length > 0 && (
        <>
          <h2>Niet meer actief</h2>
          <ul>
            {inactief.map((x) => (
              <li key={x.id}><Link href={`/bedrijfsprofiel/personen/${x.id}`}>{x.voornaam} {x.achternaam}</Link>
                <span className="uitleg"> sinds {x.inactiefOp!.toLocaleDateString("nl-BE", { timeZone: "Europe/Brussels" })}</span></li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
