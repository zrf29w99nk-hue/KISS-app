import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { categorieenVan } from "@/kern/logboek-categorieen";
import { archiefKeuze, lijstLogboek, magVertrouwelijkZien, magVerwerken, STATUS_NAMEN } from "@/kern/logboek";
import { archiveerInactieveItems, logboekInstellingen } from "@/kern/logboek-verwerking";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { LogboekLijst } from "@/components/LogboekLijst";

type Zoek = Record<string, string | string[] | undefined>;
const een = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const LIMIET = 200;

export default async function Logboek({ searchParams }: { searchParams: Promise<Zoek> }) {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "logboek.invoeren")) return <GeenToegangMelding tekst="Je hebt geen toegang tot het logboek." />;
  const sp = await searchParams;
  const verwerker = magVerwerken(ctx);
  const filter = {
    zoek: een(sp.zoek), categorie: een(sp.categorie), status: een(sp.status), archief: een(sp.archief),
    verwijderd: verwerker && een(sp.verwijderd) === "ja", enkelEigen: een(sp.eigen) === "ja",
  };
  // Eerst de automatische archivering (bekijken zelf telt niet als activiteit).
  await archiveerInactieveItems(ctx);
  const [items, instellingen, categorieen] = await Promise.all([
    lijstLogboek(ctx, { ...filter, limiet: LIMIET }), logboekInstellingen(ctx), categorieenVan(ctx),
  ]);
  const archief = archiefKeuze(filter);
  const gefilterd = !!(filter.zoek || filter.categorie || filter.status || filter.archief || filter.verwijderd || filter.enkelEigen);

  return (
    <>
      <h1>Logboek</h1>
      <p className="uitleg">
        {!heeftRecht(ctx, "logboek.lezen")
          ? "Je ziet enkel je eigen logboekitems."
          : magVertrouwelijkZien(ctx)
            ? `Alle logboekitems van ${ctx.bedrijf.naam}, ook de vertrouwelijke.`
            : `Alle logboekitems van ${ctx.bedrijf.naam}, behalve vertrouwelijke items van anderen.`}
        {" "}Nieuw item? Gebruik de <Link href="/">snelle invoer op het beginscherm</Link>.
      </p>
      <p className="uitleg">
        Standaard zie je de werklijst, zonder gearchiveerde items. Items zonder activiteit gedurende {instellingen.archiefNaDagen} dagen
        gaan automatisch naar het archief; ze blijven doorzoekbaar en behouden hun status.
        {verwerker && <> <Link href="/logboek/jaarcijfers">Jaarcijfers</Link></>}
        {heeftRecht(ctx, "logboek.instellingen") && <> · <Link href="/logboek/instellingen">Instellingen logboek</Link></>}
      </p>

      <form className="filterbalk" method="get">
        <label>Zoeken
          <input name="zoek" defaultValue={filter.zoek} placeholder="Woord uit titel of tekst, of nummer (LB-2026-0001)" />
        </label>
        <label>Categorie
          <select name="categorie" defaultValue={filter.categorie}>
            <option value="">Alle</option>
            {categorieen.map((c) => <option key={c.code} value={c.code}>{c.naam}{c.actief ? "" : " (uitgeschakeld)"}</option>)}
            <option value="geen">Zonder categorie</option>
          </select>
        </label>
        <label>Status
          <select name="status" defaultValue={filter.status}>
            <option value="">Alle</option>
            <option value="te_verwerken">Nog te verwerken (Nieuw en In verwerking)</option>
            {Object.entries(STATUS_NAMEN).map(([code, naam]) => <option key={code} value={code}>{naam}</option>)}
          </select>
        </label>
        <label>Archief
          <select name="archief" defaultValue={filter.archief}>
            <option value="">{filter.zoek ? "Standaard (bij zoeken: alles)" : "Standaard (werklijst)"}</option>
            <option value="werklijst">Werklijst (zonder archief)</option>
            <option value="archief">Enkel gearchiveerd</option>
            <option value="alles">Alles</option>
          </select>
        </label>
        {verwerker && (
          <label className="vinkje">
            <input type="checkbox" name="verwijderd" value="ja" defaultChecked={filter.verwijderd} /> Enkel verwijderde items
          </label>
        )}
        <label className="vinkje">
          <input type="checkbox" name="eigen" value="ja" defaultChecked={filter.enkelEigen} /> Enkel mijn items
        </label>
        <button className="knop" type="submit">Zoeken</button>
        {gefilterd && <Link href="/logboek">Wissen</Link>}
      </form>

      {items.length === 0
        ? <p className="melding">{gefilterd ? "Geen logboekitems gevonden met deze zoekopdracht." : "Nog geen logboekitems."}</p>
        : <LogboekLijst items={items} categorieen={categorieen} />}
      {archief !== "werklijst" && !filter.verwijderd && (
        <p className="uitleg">Weergave: {archief === "archief" ? "enkel gearchiveerde items" : "werklijst én archief"}.</p>
      )}
      {items.length === LIMIET && (
        <p className="uitleg">Enkel de {LIMIET} meest recente resultaten worden getoond. Verfijn je zoekopdracht.</p>
      )}
    </>
  );
}
