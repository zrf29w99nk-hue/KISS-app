import type { NextRequest } from "next/server";
import { leesActiefBedrijf } from "@/kern/sessie";
import { bestandVoorDownload } from "@/kern/bestanden";

/**
 * Een bestand openen. Elke keer opnieuw: aangemeld? toegang tot het actieve
 * bedrijf? bestand van dat bedrijf? recht om het te openen? Anders "niet
 * gevonden", zonder te verklappen of het bestand bestaat.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const bedrijf = await leesActiefBedrijf();
  if (!bedrijf) return new Response("Niet gevonden.", { status: 404 });
  const b = await bestandVoorDownload(bedrijf, id);
  if (!b) return new Response("Niet gevonden.", { status: 404 });

  // Afbeeldingen en PDF mogen in de browser openen; al de rest wordt gedownload.
  const tonen = req.nextUrl.searchParams.get("weergave") === "tonen"
    && (b.mimeType.startsWith("image/") || b.mimeType === "application/pdf");
  const veiligeNaam = b.naam.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(b.stroom, {
    headers: {
      "Content-Type": b.mimeType,
      "Content-Length": String(b.grootte),
      "Content-Disposition": `${tonen ? "inline" : "attachment"}; filename="${veiligeNaam}"; filename*=UTF-8''${encodeURIComponent(b.naam)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
