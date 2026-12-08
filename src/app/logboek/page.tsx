import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { CATEGORIEEN, lijstLogboek, magAllesZien, STATUS_NAMEN } from "@/kern/logboek";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { LogboekLijst } from "@/components/LogboekLijst";

type Zoek = Record<string, string | string[] | undefined>;
const een = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const LIMIET = 200;

export default async function Logboek({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "logboek.invoeren")) return <GeenToegangMelding tekst="Je hebt geen toegang tot het logboek." />;
  const sp = await searchParams;
  const filter = {
    zoek: een(sp.zoek), categorie: een(sp.categorie), status: een(sp.status), enkelEigen: een(sp.eigen) === "ja",
  };
  const alles = magAllesZien(ctx);
  const items = await lijstLogboek(ctx, { ...filter, limiet: LIMIET });
  const gefilterd = !!(filter.zoek || filter.categorie || filter.status || filter.enkelEigen);

  return (
    <>
      <h1>Logboek</h1>
      <p className="uitleg">
        {alles
          ? `Alle logboekitems van ${ctx.bedrijf.naam}.`
          : `Je ziet de logboekitems die je zelf invoerde in ${ctx.bedrijf.naam}.`}
        {" "}Nieuw item? Gebruik de <Link href="/">snelle invoer op het beginscherm</Link>.
      </p>

      <form className="filterbalk" method="get">
        <label>Zoeken
          <input name="zoek" defaultValue={filter.zoek} placeholder="Woord uit titel of tekst, of nummer (LB-2026-0001)" />
        </label>
        <label>Categorie
          <select name="categorie" defaultValue={filter.categorie}>
            <option value="">Alle</option>
            {CATEGORIEEN.map((c) => <option key={c.code} value={c.code}>{c.naam}</option>)}
            <option value="geen">Zonder categorie</option>
          </select>
        </label>
        <label>Status
          <select name="status" defaultValue={filter.status}>
            <option value="">Alle</option>
            {Object.entries(STATUS_NAMEN).map(([code, naam]) => <option key={code} value={code}>{naam}</option>)}
          </select>
        </label>
        {alles && (
          <label className="vinkje">
            <input type="checkbox" name="eigen" value="ja" defaultChecked={filter.enkelEigen} /> Enkel mijn items
          </label>
        )}
        <button className="knop" type="submit">Zoeken</button>
        {gefilterd && <Link href="/logboek">Wissen</Link>}
      </form>

      {items.length === 0
        ? <p className="melding">{gefilterd ? "Geen logboekitems gevonden met deze zoekopdracht." : "Nog geen logboekitems."}</p>
        : <LogboekLijst items={items} metAuteur={alles} />}
      {items.length === LIMIET && (
        <p className="uitleg">Enkel de {LIMIET} meest recente resultaten worden getoond. Verfijn je zoekopdracht.</p>
      )}
    </>
  );
}
