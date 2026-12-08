import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { huidigJaar, jaarcijfersLogboek } from "@/kern/jaarcijfers";
import { GeenToegangMelding } from "@/components/GeenToegang";

type Zoek = Record<string, string | string[] | undefined>;

/**
 * Jaarcijfers van het logboek (stap 4). Berekend uit de historiek, zodat
 * archiveren de achterstand niet kan laten verdwijnen. Definities: zie
 * src/kern/jaarcijfers-regels.ts (VOORSTEL, te bevestigen).
 */
export default async function Jaarcijfers({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "logboek.verwerken")) {
    return <GeenToegangMelding tekst="Enkel preventiemedewerkers, bedrijfsadmins en consultants zien de jaarcijfers van het logboek." />;
  }
  const sp = await searchParams;
  const nu = huidigJaar();
  const gevraagd = Number(Array.isArray(sp.jaar) ? sp.jaar[0] : sp.jaar);
  const jaar = Number.isInteger(gevraagd) && gevraagd >= 2000 && gevraagd <= nu ? gevraagd : nu;
  const { cijfers: c, jaren } = await jaarcijfersLogboek(ctx, jaar);
  const lopend = jaar === nu;
  const einde = lopend ? "vandaag" : `31/12/${jaar}`;

  const rijen: { label: string; uitleg: string; waarde: number; sub?: boolean }[] = [
    { label: "Nieuwe registraties", uitleg: `Items ingevoerd in ${jaar}, ook als ze later verwijderd werden.`, waarde: c.nieuw },
    { label: "Verwerkte registraties", uitleg: `Items die in ${jaar} voor het eerst de status Verwerkt kregen, ongeacht het registratiejaar. Heropenen en opnieuw verwerken telt niet dubbel.`, waarde: c.verwerkt },
    { label: `Nog niet verwerkt op ${einde}`, uitleg: `Alle items ingevoerd tot ${einde} zonder status Verwerkt, gearchiveerd of niet. Verwijderde items tellen niet mee.`, waarde: c.onverwerktEinde },
    { label: "waarvan in het archief", uitleg: `Deel van de achterstand dat op ${einde} gearchiveerd was.`, waarde: c.onverwerktEindeGearchiveerd, sub: true },
    { label: "Onverwerkt gearchiveerd", uitleg: `Items die in ${jaar} gearchiveerd werden zonder status Verwerkt (elk item één keer).`, waarde: c.onverwerktGearchiveerd },
    { label: "waarvan automatisch", uitleg: "Na de termijn zonder activiteit.", waarde: c.onverwerktGearchiveerdAutomatisch, sub: true },
    { label: "waarvan handmatig", uitleg: "Door een verwerker.", waarde: c.onverwerktGearchiveerdHandmatig, sub: true },
    { label: "Verwijderd", uitleg: `Items verwijderd in ${jaar} (gewone verwijderfunctie) en op ${einde} nog steeds verwijderd.`, waarde: c.verwijderd },
  ];

  return (
    <>
      <p><Link href="/logboek">← Logboek</Link></p>
      <h1>Jaarcijfers logboek {jaar}{lopend && " (lopend jaar)"}</h1>
      <p className="uitleg">
        Voor {ctx.bedrijf.naam}. Berekend uit de historiek van elk item (Belgische tijd), niet uit de huidige toestand. Archiveren
        verandert de achterstand dus niet. Vertrouwelijke items tellen mee; er wordt geen inhoud getoond.
      </p>
      <form method="get" className="filterbalk">
        <label>Jaar
          <select name="jaar" defaultValue={String(jaar)}>
            {jaren.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
        </label>
        <button className="knop" type="submit">Tonen</button>
      </form>
      <table className="tabel cijfers">
        <thead><tr><th>Teller</th><th>Aantal</th><th>Definitie</th></tr></thead>
        <tbody>
          {rijen.map((r) => (
            <tr key={r.label}>
              <td className={r.sub ? "sub" : undefined}>{r.label}</td>
              <td className="getal">{r.waarde}</td>
              <td className="uitleg">{r.uitleg}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="uitleg">
        Deze definities zijn een voorstel en moeten nog inhoudelijk bevestigd worden. Ze zijn geen wettelijke rapportering.
      </p>
    </>
  );
}
