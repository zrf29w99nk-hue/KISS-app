import Link from "next/link";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { LogTabel } from "@/components/LogTabel";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { leesBedrijfslog, LOG_PAGINA } from "@/kern/activiteitenlog";

export default async function Activiteitenlog({ searchParams }: { searchParams: Promise<{ voor?: string }> }) {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx.rol, "bedrijf.activiteitenlog")) {
    return <GeenToegangMelding tekst="Enkel een bedrijfsadmin of een gemachtigde consultant kan het activiteitenlog openen." />;
  }
  const { voor } = await searchParams;
  const voorId = voor && /^\d+$/.test(voor) ? Number(voor) : undefined;
  const { rijen, context } = await leesBedrijfslog(ctx, { voor: voorId });
  const laatste = rijen.at(-1);

  return (
    <>
      <h1>Technisch activiteitenlog</h1>
      <p className="uitleg">
        Wie wijzigde wat in {ctx.bedrijf.naam}, en wanneer. De databank houdt dit zelf bij; niemand kan
        het log aanpassen of wissen. Dit is geen inhoudelijk logboek: daarvoor dient het hoofdstuk Logboek.
        Tijdstippen in Belgische tijd.
      </p>
      {voorId && <p><Link href="/instellingen/activiteitenlog">Naar de nieuwste activiteiten</Link></p>}
      <LogTabel rijen={rijen} context={context} />
      {rijen.length === LOG_PAGINA && laatste && (
        <p><Link href={`/instellingen/activiteitenlog?voor=${laatste.id}`}>Oudere activiteiten</Link></p>
      )}
    </>
  );
}
