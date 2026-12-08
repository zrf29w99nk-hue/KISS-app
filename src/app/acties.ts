"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh, revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, metUitvoerder } from "@/db";
import { user } from "@/db/schema";
import { getAuth, MIN_WACHTWOORD } from "@/kern/auth";
import {
  BEDRIJF_COOKIE, contextVoorActie, foutBoodschap, huidigeGebruiker, leesSessie, leesSessieVers,
} from "@/kern/sessie";
import {
  kenToegangToe, laadBedrijfsContext, maakBedrijf, trekToegangIn, vereisRecht, wijzigBedrijfsnaam, wijzigRol, zetModule,
} from "@/kern/toegang";
import { beeindigGebruik, laadBestandOp, registreerGebruik, verwijderBestand, type NieuwBestand } from "@/kern/bestanden";
import { maakLogboekitem, verwijderBijlage, voegBijlagenToe, wijzigLogboekitem } from "@/kern/logboek";
import {
  archiveer, herstel, maakVerwijderingOngedaan, verwijderLogboekitem, wijzigArchieftermijn, wijzigStatus,
} from "@/kern/logboek-verwerking";

export interface ActieStaat {
  fout?: string;
  ok?: string;
  /** Eenmalig getoond tijdelijk wachtwoord voor een nieuw account. */
  nieuwAccount?: { email: string; wachtwoord: string };
  /** Net bewaard logboekitem (snelle invoer). */
  nieuwItem?: { id: string; nummer: string };
}

/**
 * Wist alle eerder getoonde schermen in de browser. Nodig na aanmelden,
 * afmelden, wachtwoordwijziging en bedrijfswissel: anders kan de browser een
 * scherm uit de vorige toestand (of van het vorige bedrijf) opnieuw tonen.
 */
function vergeetSchermen() {
  revalidatePath("/", "layout");
  refresh();
}

const tekst = (fd: FormData, veld: string) => String(fd.get(veld) ?? "");

/* ---------- Aanmelden en afmelden ---------- */

export async function meldAan(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let moetWijzigen = false;
  try {
    const r = await getAuth().api.signInEmail({
      body: { email: tekst(fd, "email").trim().toLowerCase(), password: tekst(fd, "wachtwoord") },
      headers: await headers(),
    });
    const [u] = await getDb().select({ w: user.wachtwoordWijzigen, b: user.geblokkeerd }).from(user).where(eq(user.id, r.user.id));
    if (u?.b) {
      await getAuth().api.revokeSessions({ headers: await headers() }).catch(() => {});
      return { fout: "Aanmelden mislukt. Controleer je e-mailadres en wachtwoord." };
    }
    moetWijzigen = !!u?.w;
  } catch {
    // Bewust dezelfde boodschap voor onbekend e-mailadres en fout wachtwoord.
    return { fout: "Aanmelden mislukt. Controleer je e-mailadres en wachtwoord." };
  }
  vergeetSchermen();
  // Rechtstreeks naar de juiste pagina, zonder tussenstap die de browser kan onthouden.
  redirect(moetWijzigen ? "/account/wachtwoord" : "/kies-bedrijf");
}

export async function meldAf() {
  await getAuth().api.signOut({ headers: await headers() });
  (await cookies()).delete(BEDRIJF_COOKIE);
  vergeetSchermen();
  redirect("/inloggen");
}

export async function wijzigWachtwoord(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const g = await leesSessieVers();
  if (!g) redirect("/inloggen");
  const nieuw = tekst(fd, "nieuw");
  if (nieuw.length < MIN_WACHTWOORD) return { fout: `Kies een wachtwoord van minstens ${MIN_WACHTWOORD} tekens.` };
  if (nieuw !== tekst(fd, "herhaal")) return { fout: "De twee nieuwe wachtwoorden zijn niet gelijk." };
  try {
    await getAuth().api.changePassword({
      body: { currentPassword: tekst(fd, "huidig"), newPassword: nieuw, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch {
    return { fout: "Wijzigen mislukt. Controleer je huidige wachtwoord." };
  }
  await metUitvoerder(g.id, (tx) =>
    tx.update(user).set({ wachtwoordWijzigen: false, updatedAt: new Date() }).where(eq(user.id, g.id)));
  vergeetSchermen();
  redirect("/kies-bedrijf");
}

/* ---------- Bedrijfskeuze ---------- */

export async function kiesBedrijf(fd: FormData) {
  const g = await huidigeGebruiker();
  const ctx = await laadBedrijfsContext(g, tekst(fd, "bedrijfId"));
  if (!ctx) redirect("/kies-bedrijf?fout=geen-toegang");
  (await cookies()).set(BEDRIJF_COOKIE, ctx.bedrijf.id, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
  });
  vergeetSchermen();
  redirect("/");
}

/* ---------- Bedrijfsinstellingen ---------- */

export async function bewaarBedrijfsnaam(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await wijzigBedrijfsnaam(ctx, tekst(fd, "naam"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/", "layout");
  return { ok: "Bedrijfsnaam bewaard." };
}

export async function voegToegangToe(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    const email = tekst(fd, "email");
    const r = await kenToegangToe(ctx, { email, naam: tekst(fd, "naam"), rol: tekst(fd, "rol") });
    revalidatePath("/instellingen");
    return r.tijdelijkWachtwoord
      ? { ok: "Nieuw account aangemaakt en toegang gegeven.", nieuwAccount: { email: email.trim().toLowerCase(), wachtwoord: r.tijdelijkWachtwoord } }
      : { ok: "Toegang gegeven aan een bestaand account." };
  } catch (e) { return { fout: foutBoodschap(e) }; }
}

export async function bewaarRol(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await wijzigRol(ctx, tekst(fd, "toegangId"), tekst(fd, "rol"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/instellingen");
  return { ok: "Rol gewijzigd." };
}

export async function intrekken(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await trekToegangIn(ctx, tekst(fd, "toegangId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/instellingen");
  return { ok: "Toegang ingetrokken." };
}

/* ---------- KIS-beheer ---------- */

export async function nieuwBedrijf(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const g = await leesSessie();
  if (!g) redirect("/inloggen");
  try {
    const email = tekst(fd, "email");
    const r = await maakBedrijf(g.id, {
      naam: tekst(fd, "bedrijfsnaam"),
      beheerder: { email, naam: tekst(fd, "naam"), rol: tekst(fd, "rol") },
    });
    revalidatePath("/beheer");
    return r.tijdelijkWachtwoord
      ? { ok: "Bedrijf aangemaakt, met een nieuw account als eerste beheerder.", nieuwAccount: { email: email.trim().toLowerCase(), wachtwoord: r.tijdelijkWachtwoord } }
      : { ok: "Bedrijf aangemaakt. Het bestaande account is eerste beheerder." };
  } catch (e) { return { fout: foutBoodschap(e) }; }
}

export async function bewaarModule(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const g = await leesSessie();
  if (!g) redirect("/inloggen");
  try {
    await zetModule(g.id, tekst(fd, "bedrijfId"), tekst(fd, "module"), tekst(fd, "actief") === "aan");
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/beheer");
  return { ok: "Bewaard." };
}

/* ---------- Bestanden (testpagina stap 2) ---------- */

export async function laadOp(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    const f = fd.get("bestand");
    if (!(f instanceof File) || f.size === 0) return { fout: "Kies een bestand." };
    await laadBestandOp(ctx, { naam: f.name, inhoud: new Uint8Array(await f.arrayBuffer()) });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/instellingen/bestanden");
  return { ok: "Bestand opgeladen." };
}

export async function verwijderBestandActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await verwijderBestand(ctx, tekst(fd, "bestandId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/instellingen/bestanden");
  return { ok: "Bestand verwijderd (gemarkeerd; de inhoud blijft bewaard)." };
}

/** Enkel voor de testpagina: doet alsof een dossier het bestand gebruikt. */
export async function wisselTestgebruik(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    vereisRecht(ctx, "bedrijf.instellingen");
    const gebruikId = tekst(fd, "gebruikId");
    if (gebruikId) await beeindigGebruik(ctx, gebruikId);
    else await registreerGebruik(ctx, tekst(fd, "bestandId"), "test", "testpagina");
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/instellingen/bestanden");
  return { ok: "Bewaard." };
}

/* ---------- Logboek (stap 3) ---------- */

async function bijlagenUit(fd: FormData): Promise<NieuwBestand[]> {
  const files = fd.getAll("bijlagen").filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(files.map(async (f) => ({ naam: f.name, inhoud: new Uint8Array(await f.arrayBuffer()) })));
}

export async function snelleInvoer(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    const r = await maakLogboekitem(ctx,
      { titel: tekst(fd, "titel"), tekst: tekst(fd, "tekst"), categorie: tekst(fd, "categorie"), vertrouwelijk: tekst(fd, "vertrouwelijk") === "ja" },
      await bijlagenUit(fd));
    revalidatePath("/logboek");
    revalidatePath("/");
    return { ok: `Bewaard als ${r.nummer}.`, nieuwItem: r };
  } catch (e) { return { fout: foutBoodschap(e) }; }
}

export async function bewaarLogboekitem(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const id = tekst(fd, "itemId");
  try {
    const ctx = await contextVoorActie(fd);
    await wijzigLogboekitem(ctx, id, { titel: tekst(fd, "titel"), tekst: tekst(fd, "tekst"), categorie: tekst(fd, "categorie"), vertrouwelijk: tekst(fd, "vertrouwelijk") === "ja" });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/logboek");
  revalidatePath(`/logboek/${id}`);
  return { ok: "Wijzigingen bewaard." };
}

export async function voegBijlagenToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const id = tekst(fd, "itemId");
  try {
    const ctx = await contextVoorActie(fd);
    await voegBijlagenToe(ctx, id, await bijlagenUit(fd));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath(`/logboek/${id}`);
  return { ok: "Bijlagen toegevoegd." };
}

export async function verwijderBijlageActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const id = tekst(fd, "itemId");
  try {
    const ctx = await contextVoorActie(fd);
    await verwijderBijlage(ctx, id, tekst(fd, "gebruikId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath(`/logboek/${id}`);
  return { ok: "Bijlage losgekoppeld. Het bestand zelf blijft bewaard." };
}

/* ---------- Logboek: verwerking en archief (stap 4) ---------- */

/** Voert een handeling op één logboekitem uit en ververst lijst, detail en beginscherm. */
async function logboekHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>, id: string) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  const id = tekst(fd, "itemId");
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx, id);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/logboek");
  revalidatePath(`/logboek/${id}`);
  revalidatePath("/");
  return { ok };
}

export async function wijzigStatusActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return logboekHandeling(fd, (ctx, id) => wijzigStatus(ctx, id, tekst(fd, "status"), tekst(fd, "toelichting")), "Status gewijzigd.");
}

export async function archiveerActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return logboekHandeling(fd, (ctx, id) => archiveer(ctx, id, tekst(fd, "toelichting")), "Gearchiveerd.");
}

export async function herstelActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return logboekHandeling(fd, (ctx, id) => herstel(ctx, id), "Hersteld uit het archief.");
}

export async function verwijderLogboekitemActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return logboekHandeling(fd, (ctx, id) => verwijderLogboekitem(ctx, id, tekst(fd, "reden")),
    "Verwijderd. Een verwerker kan dit nog ongedaan maken.");
}

export async function verwijderingOngedaanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return logboekHandeling(fd, (ctx, id) => maakVerwijderingOngedaan(ctx, id), "Verwijdering ongedaan gemaakt.");
}

export async function bewaarArchieftermijn(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await wijzigArchieftermijn(ctx, Number(tekst(fd, "dagen")));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/logboek");
  revalidatePath("/logboek/instellingen");
  return { ok: "Archieftermijn bewaard." };
}
