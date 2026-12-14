import { notFound } from "next/navigation";
import { MODULES, vindModule, statusLabel } from "@/modules/registry";
import { actiefBedrijf } from "@/kern/sessie";
import { moduleBeschikbaar, moduleNiveau } from "@/kern/toegang";

export function generateStaticParams() {
  // Gebouwde hoofdstukken hebben een eigen pagina (bv. /logboek).
  return MODULES.filter((m) => m.status !== "beschikbaar").map((m) => ({ module: m.slug }));
}

export default async function ModulePagina({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const m = vindModule(module);
  if (!m || m.status === "beschikbaar") notFound();
  const ctx = await actiefBedrijf();
  if (m.fase === 1 && !(await moduleBeschikbaar(ctx, m.slug))) {
    return (
      <>
        <h1>{m.naam}</h1>
        <p className="melding">Deze module zit niet in het abonnement van {ctx.bedrijf.naam}.</p>
      </>
    );
  }
  if (m.fase === 1 && moduleNiveau(ctx, m.slug) === "geen") {
    return (
      <>
        <h1>{m.naam}</h1>
        <p className="melding">Je hebt geen toegang tot deze module. Vraag het eventueel aan een admin van {ctx.bedrijf.naam}.</p>
      </>
    );
  }
  return (
    <>
      <h1>{m.naam} <span className="badge">{statusLabel(m.status)}</span></h1>
      <p>{m.omschrijving}</p>
      <p className="melding">
        {m.status === "later"
          ? "Deze module is voorzien voor een latere fase en werkt nog niet."
          : "Dit hoofdstuk wordt nog gebouwd. Er kan hier nog niets worden ingevoerd of bewaard."}
      </p>
    </>
  );
}
