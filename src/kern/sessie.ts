import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { GeenToegang, KisFout, laadBedrijfsContext, type BedrijfsContext, type Gebruiker } from "./toegang";

/** Cookie met het actieve bedrijf. Wordt bij elke opvraging opnieuw gecontroleerd. */
export const BEDRIJF_COOKIE = "kis_bedrijf";

interface SessieGebruiker extends Gebruiker { wachtwoordWijzigen: boolean }

/**
 * Leest de sessie rechtstreeks, zonder tussengeheugen. Gebruik dit in
 * serveracties die de gebruiker wijzigen (bv. wachtwoord).
 */
export async function leesSessieVers(): Promise<SessieGebruiker | null> {
  // Eerst de aanvraag lezen: zo raakt het voorbereiden van pagina's tijdens de build de databank niet.
  const h = await headers();
  const s = await getAuth().api.getSession({ headers: h });
  if (!s) return null;
  const u = s.user as typeof s.user & { kisBeheerder?: boolean; wachtwoordWijzigen?: boolean; geblokkeerd?: boolean };
  if (u.geblokkeerd) return null;
  return { id: u.id, naam: u.name, email: u.email, kisBeheerder: !!u.kisBeheerder, wachtwoordWijzigen: !!u.wachtwoordWijzigen };
}

/** Leest de sessie (één keer per opvraging). Geeft null als niemand aangemeld is. */
export const leesSessie = cache(leesSessieVers);

/** Vereist een aangemelde gebruiker; stuurt anders naar het aanmeldscherm. */
export async function huidigeGebruiker(opties: { wachtwoordpagina?: boolean } = {}): Promise<SessieGebruiker> {
  const g = await leesSessie();
  if (!g) redirect("/inloggen");
  if (g.wachtwoordWijzigen && !opties.wachtwoordpagina) redirect("/account/wachtwoord");
  return g;
}

/** Het actieve bedrijf, of null als er geen (geldig) gekozen is. */
export const leesActiefBedrijf = cache(async (): Promise<BedrijfsContext | null> => {
  const g = await leesSessie();
  if (!g || g.wachtwoordWijzigen) return null;
  const id = (await cookies()).get(BEDRIJF_COOKIE)?.value;
  if (!id) return null;
  return laadBedrijfsContext({ id: g.id, naam: g.naam, email: g.email, kisBeheerder: g.kisBeheerder }, id);
});

/** Vereist een actief bedrijf waartoe de gebruiker nu nog toegang heeft. */
export async function actiefBedrijf(): Promise<BedrijfsContext> {
  await huidigeGebruiker();
  const ctx = await leesActiefBedrijf();
  if (!ctx) redirect("/kies-bedrijf");
  return ctx;
}

/**
 * Voor serveracties: controleert dat het formulier bedoeld was voor het bedrijf
 * dat nu actief is. Voorkomt dat een oud tabblad iets wijzigt in een ander
 * bedrijf nadat de gebruiker elders van bedrijf wisselde.
 */
export async function contextVoorActie(formData: FormData): Promise<BedrijfsContext> {
  const ctx = await leesActiefBedrijf();
  if (!ctx) throw new GeenToegang("Je bent niet (meer) aangemeld in een bedrijf. Vernieuw de pagina.");
  if (formData.get("bedrijfId") !== ctx.bedrijf.id) {
    throw new KisFout(`Je actieve bedrijf is intussen gewijzigd naar ${ctx.bedrijf.naam}. Vernieuw de pagina en probeer opnieuw.`);
  }
  return ctx;
}

/** Zet een fout om naar een boodschap voor het scherm, zonder technische details te lekken. */
export function foutBoodschap(fout: unknown): string {
  if (fout instanceof KisFout) return fout.message;
  console.error(fout);
  return "Er liep iets mis. Probeer het opnieuw of contacteer de beheerder.";
}
