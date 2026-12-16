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
  kenToegangToe, laadBedrijfsContext, maakBedrijf, neemRechtenOver, persoonVoorGebruiker, trekToegangIn, vereisRecht, wijzigRol,
  zetModule, zetModuleNiveaus,
} from "@/kern/toegang";
import { beeindigGebruik, laadBestandOp, registreerGebruik, verwijderBestand, type NieuwBestand } from "@/kern/bestanden";
import { maakLogboekitem, verwijderBijlage, voegBijlagenToe, wijzigLogboekitem } from "@/kern/logboek";
import {
  beeindigNace, beeindigRol, hefEenheidOp, kenRolToe, maakEenheid, maakHoofdactiviteit, maakPersoon, voegNaceToe,
  wijzigEenheid, wijzigIdentiteit, wijzigKenmerken, wijzigPersoon, zetPersoonActief,
} from "@/kern/bedrijfsprofiel";
import {
  hernoemCategorie, verplaatsCategorie, voegCategorieToe, zetCategorieActief,
} from "@/kern/logboek-categorieen";
import {
  laatVervallen, maakDocument, maakVersieDefinitief, neemOpnieuwInGebruik, schrapConcept, voegVersieToe, wijzigDocument,
} from "@/kern/documenten";
import {
  beeindigExternContact, beeindigExterneOrganisatie, bewaarLogo, maakExternContact, maakExterneOrganisatie, nieuweBeleidsverklaring,
  verwijderLogo, wijzigExternContact, wijzigExterneOrganisatie, wijzigHuisstijlKleur, wijzigNoodgegevens,
} from "@/kern/profiel-deel2";
import { hernoemSoort, verplaatsSoort, voegSoortToe, zetSoortActief } from "@/kern/document-soorten";
import {
  evalueerActie, haalUitPlan, koppelLogboekAanActie, maakActie, maakVervolgactie, maakActieUitLogboek, neemOpInPlan, ontkoppelLogboekVanActie, schrapActie,
  verwijderActieBijlage, voegActieBijlagenToe, koppelDocumentAanActie, ontkoppelDocumentVanActie, volgActieOp, werkPlanningBij, wijzigActie, wisActie,
} from "@/kern/acties";
import { actualiseerGpp, maakPlan, neemOverUitVorigPlan, stelPlanVast, wijzigPlan } from "@/kern/plannen";
import { hernoemDomein, voegDomeinToe, zetDomeinActief } from "@/kern/actie-domeinen";
import {
  archiveer, herstel, maakVerwijderingOngedaan, verwijderLogboekitem, wijzigArchieftermijn, wijzigStatus,
} from "@/kern/logboek-verwerking";

export interface ActieStaat {
  fout?: string;
  ok?: string;
  /** Eenmalig getoond tijdelijk wachtwoord voor een nieuw account. */
  nieuwAccount?: { email: string; wachtwoord: string };
  /** Net bewaard document (bibliotheek). */
  nieuwDocument?: { id: string; nummer: string };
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

/** Moduleniveaus van één gebruiker (velden niveau_<module>). */
export async function bewaarModuleNiveaus(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    const niveaus: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith("niveau_")) niveaus[k.slice(7)] = String(v);
    await zetModuleNiveaus(ctx, tekst(fd, "gebruikerId"), niveaus);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/", "layout");
  return { ok: "Modules bewaard." };
}

export async function rechtenOvernemen(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await neemRechtenOver(ctx, tekst(fd, "gebruikerId"), tekst(fd, "vanGebruikerId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/", "layout");
  return { ok: "Rechten overgenomen." };
}

/** Maakt (indien nodig) de persoon in het bedrijfsprofiel aan en opent die, om functie en leidinggevende in te vullen. */
export async function persoonVanGebruiker(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let id: string;
  try {
    const ctx = await contextVoorActie(fd);
    id = await persoonVoorGebruiker(ctx, tekst(fd, "gebruikerId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/", "layout");
  redirect(`/bedrijfsprofiel/personen/${id}`);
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

/* ---------- Logboekcategorieën (stap 5) ---------- */

async function categorieHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/logboek/instellingen");
  revalidatePath("/logboek");
  revalidatePath("/");
  return { ok };
}

export async function voegCategorieToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return categorieHandeling(fd, (ctx) => voegCategorieToe(ctx, tekst(fd, "naam")), "Categorie toegevoegd.");
}

export async function hernoemCategorieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return categorieHandeling(fd, (ctx) => hernoemCategorie(ctx, tekst(fd, "code"), tekst(fd, "naam")), "Naam bewaard.");
}

export async function zetCategorieActiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const aan = tekst(fd, "actief") === "ja";
  return categorieHandeling(fd, (ctx) => zetCategorieActief(ctx, tekst(fd, "code"), aan), aan ? "Ingeschakeld." : "Uitgeschakeld.");
}

export async function verplaatsCategorieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const richting = tekst(fd, "richting") === "op" ? "op" : "neer";
  return categorieHandeling(fd, (ctx) => verplaatsCategorie(ctx, tekst(fd, "code"), richting), "Volgorde gewijzigd.");
}

/* ---------- Bedrijfsprofiel deel I (stap 5) ---------- */

async function profielHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>) => Promise<unknown>, ok: string, layout = false): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  // Het profiel wordt op meerdere plaatsen getoond (overzicht, personen, kopbalk): alles verversen.
  revalidatePath(layout ? "/" : "/bedrijfsprofiel", "layout");
  return { ok };
}

export async function bewaarKenmerken(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigKenmerken(ctx, {
    aantalWerknemers: tekst(fd, "aantalWerknemers"), categorieOnderneming: tekst(fd, "categorieOnderneming"),
    ipaOpleidingsniveau: tekst(fd, "ipaOpleidingsniveau"),
  }), "Kenmerken bewaard.");
}

export async function bewaarIdentiteit(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const v = (k: string) => tekst(fd, k);
  return profielHandeling(fd, (ctx) => wijzigIdentiteit(ctx, {
    naam: v("naam"), vennootschapsvorm: v("vennootschapsvorm") === "andere" ? v("vennootschapsvormAndere") : v("vennootschapsvorm"),
    ondernemingsnummer: v("ondernemingsnummer"), activiteiten: v("activiteiten"),
    adresStraat: v("adresStraat"), adresPostcode: v("adresPostcode"), adresGemeente: v("adresGemeente"), adresLand: v("adresLand"),
    telefoon: v("telefoon"), email: v("email"), website: v("website"),
  }), "Bedrijfsgegevens bewaard.", true);
}

export async function voegNaceToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => voegNaceToe(ctx, {
    code: tekst(fd, "code"), omschrijving: tekst(fd, "omschrijving"), hoofdactiviteit: tekst(fd, "hoofdactiviteit") === "ja",
  }), "NACE-code toegevoegd.");
}

export async function hoofdactiviteitActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => maakHoofdactiviteit(ctx, tekst(fd, "naceId")), "Hoofdactiviteit gewijzigd.");
}

export async function beeindigNaceActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => beeindigNace(ctx, tekst(fd, "naceId")), "NACE-code beëindigd. Ze blijft in de historiek.");
}

const eenheidUit = (fd: FormData) => ({
  soort: tekst(fd, "soort"), naam: tekst(fd, "naam"), bovenliggendeId: tekst(fd, "bovenliggendeId"),
  adresStraat: tekst(fd, "adresStraat"), adresPostcode: tekst(fd, "adresPostcode"), adresGemeente: tekst(fd, "adresGemeente"),
  opmerking: tekst(fd, "opmerking"),
});

export async function maakEenheidActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => maakEenheid(ctx, eenheidUit(fd)), "Toegevoegd.");
}

export async function wijzigEenheidActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigEenheid(ctx, tekst(fd, "eenheidId"), eenheidUit(fd)), "Bewaard.");
}

export async function hefEenheidOpActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const op = tekst(fd, "opheffen") === "ja";
  return profielHandeling(fd, (ctx) => hefEenheidOp(ctx, tekst(fd, "eenheidId"), op), op ? "Opgeheven." : "Heropend.");
}

const persoonUit = (fd: FormData) => ({
  voornaam: tekst(fd, "voornaam"), achternaam: tekst(fd, "achternaam"), functie: tekst(fd, "functie"),
  email: tekst(fd, "email"), telefoon: tekst(fd, "telefoon"), gebruikerId: tekst(fd, "gebruikerId"),
  rapporteertAanId: tekst(fd, "rapporteertAanId"),
});

export async function maakPersoonActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let id = "";
  const r = await profielHandeling(fd, async (ctx) => { id = await maakPersoon(ctx, persoonUit(fd)); }, "Persoon toegevoegd.");
  if (r.fout) return r;
  redirect(`/bedrijfsprofiel/personen/${id}`);
}

export async function wijzigPersoonActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigPersoon(ctx, tekst(fd, "persoonId"), persoonUit(fd)), "Bewaard.");
}

export async function zetPersoonActiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const actief = tekst(fd, "actief") === "ja";
  return profielHandeling(fd, (ctx) => zetPersoonActief(ctx, tekst(fd, "persoonId"), actief),
    actief ? "Opnieuw actief." : "Niet meer actief. De persoon en de historiek blijven bewaard.");
}

export async function kenRolToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => kenRolToe(ctx, {
    persoonId: tekst(fd, "persoonId"), rol: tekst(fd, "rol"), omschrijving: tekst(fd, "omschrijving"),
    eenheidId: tekst(fd, "eenheidId"), van: tekst(fd, "van"),
  }), "Rol toegekend.");
}

export async function beeindigRolActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => beeindigRol(ctx, tekst(fd, "toewijzingId"), tekst(fd, "tot")), "Rol beëindigd. Ze blijft in de historiek.");
}

/* ---------- Bedrijfsprofiel deel II (stap 7) ---------- */

export async function bewaarHuisstijlKleurActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigHuisstijlKleur(ctx, tekst(fd, "geenKleur") === "ja" ? null : tekst(fd, "kleur")), "Huisstijlkleur bewaard.");
}

export async function bewaarLogoActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, async (ctx) => bewaarLogo(ctx, await documentBestand(fd)), "Logo bewaard.", true);
}

export async function verwijderLogoActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => verwijderLogo(ctx), "Logo weggehaald. Het bestand blijft bewaard.", true);
}

export async function bewaarNoodgegevensActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigNoodgegevens(ctx, tekst(fd, "eenheidId") || null, {
    verzamelplaats: tekst(fd, "verzamelplaats"), ehbo: tekst(fd, "ehbo"), nummers: tekst(fd, "nummers"),
  }), "Noodgegevens bewaard.");
}

const organisatieUit = (fd: FormData) => ({
  soort: tekst(fd, "soort"), naam: tekst(fd, "naam"), ondernemingsnummer: tekst(fd, "ondernemingsnummer"),
  adresStraat: tekst(fd, "adresStraat"), adresPostcode: tekst(fd, "adresPostcode"), adresGemeente: tekst(fd, "adresGemeente"),
  telefoon: tekst(fd, "telefoon"), email: tekst(fd, "email"), website: tekst(fd, "website"),
  klantnummer: tekst(fd, "klantnummer"), opmerking: tekst(fd, "opmerking"), van: tekst(fd, "van"),
});

export async function maakExterneOrganisatieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => maakExterneOrganisatie(ctx, organisatieUit(fd)), "Externe organisatie toegevoegd.");
}

export async function wijzigExterneOrganisatieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigExterneOrganisatie(ctx, tekst(fd, "organisatieId"), organisatieUit(fd)), "Bewaard.");
}

export async function beeindigExterneOrganisatieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => beeindigExterneOrganisatie(ctx, tekst(fd, "organisatieId"), tekst(fd, "tot")),
    "Samenwerking beëindigd, samen met de lopende contactpersonen. Alles blijft in de historiek.");
}

const contactUit = (fd: FormData) => ({
  naam: tekst(fd, "naam"), rol: tekst(fd, "rol"), omschrijving: tekst(fd, "omschrijving"),
  telefoon: tekst(fd, "telefoon"), email: tekst(fd, "email"), van: tekst(fd, "van"),
});

export async function maakExternContactActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => maakExternContact(ctx, { organisatieId: tekst(fd, "organisatieId"), ...contactUit(fd) }), "Contactpersoon toegevoegd.");
}

export async function wijzigExternContactActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => wijzigExternContact(ctx, tekst(fd, "contactId"), contactUit(fd)), "Bewaard.");
}

export async function beeindigExternContactActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return profielHandeling(fd, (ctx) => beeindigExternContact(ctx, tekst(fd, "contactId"), tekst(fd, "tot")), "Contactpersoon beëindigd. Blijft in de historiek.");
}

export async function nieuweBeleidsverklaringActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const definitief = tekst(fd, "definitief") === "ja";
  try {
    const ctx = await contextVoorActie(fd);
    await nieuweBeleidsverklaring(ctx, await documentBestand(fd), {
      definitief, wijziging: tekst(fd, "wijziging"), versielabel: tekst(fd, "versielabel"), ...ondertekeningUit(fd),
    });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/bibliotheek", "layout");
  revalidatePath("/bedrijfsprofiel", "layout");
  return { ok: definitief ? "Beleidsverklaring bewaard en definitief gemaakt." : "Beleidsverklaring bewaard als concept. Maak ze definitief in de bibliotheek." };
}

/* ---------- Documenten en bibliotheek (stap 6) ---------- */

async function documentBestand(fd: FormData): Promise<NieuwBestand | null> {
  const f = fd.get("bestand");
  if (!(f instanceof File) || f.size === 0) return null;
  return { naam: f.name, inhoud: new Uint8Array(await f.arrayBuffer()) };
}

const documentUit = (fd: FormData) => ({
  titel: tekst(fd, "titel"), omschrijving: tekst(fd, "omschrijving"), soort: tekst(fd, "soort"),
  hoofdstuk: tekst(fd, "hoofdstuk"), vertrouwelijk: tekst(fd, "vertrouwelijk") === "ja", herzienTegen: tekst(fd, "herzienTegen"),
});

/** Stap 7: optionele ondertekening (leeg = niet ingevuld). */
const ondertekeningUit = (fd: FormData) => ({ ondertekendDoorId: tekst(fd, "ondertekendDoorId"), ondertekendOp: tekst(fd, "ondertekendOp") });

/** Documenten verschijnen in de bibliotheek én in het hoofdstuk dat ze toont: beide verversen. */
function ververs(id?: string) {
  revalidatePath("/bibliotheek");
  if (id) revalidatePath(`/bibliotheek/${id}`);
  revalidatePath("/bedrijfsprofiel");
}

export async function nieuwDocumentActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string; nummer: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await maakDocument(ctx, documentUit(fd), await documentBestand(fd), {
      definitief: tekst(fd, "definitief") === "ja", wijziging: tekst(fd, "wijziging"), versielabel: tekst(fd, "versielabel"),
    });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs();
  return { ok: `Bewaard als ${r.nummer}.`, nieuwDocument: r };
}

async function documentHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>, id: string) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  const id = tekst(fd, "documentId");
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx, id);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs(id);
  return { ok };
}

export async function nieuweVersieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const definitief = tekst(fd, "definitief") === "ja";
  return documentHandeling(fd, async (ctx, id) => voegVersieToe(ctx, id, await documentBestand(fd), {
    definitief, wijziging: tekst(fd, "wijziging"), versielabel: tekst(fd, "versielabel"), ...ondertekeningUit(fd),
  }),
    definitief ? "Nieuwe versie toegevoegd en definitief gemaakt." : "Nieuwe conceptversie toegevoegd.");
}

export async function versieDefinitiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return documentHandeling(fd, (ctx) => maakVersieDefinitief(ctx, tekst(fd, "versieId"), ondertekeningUit(fd)),
    "Versie definitief gemaakt. Ze is nu de geldende versie en kan niet meer wijzigen.");
}

export async function schrapConceptActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return documentHandeling(fd, (ctx) => schrapConcept(ctx, tekst(fd, "versieId")), "Concept geschrapt. Het blijft zichtbaar in de historiek.");
}

export async function wijzigDocumentActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return documentHandeling(fd, (ctx, id) => wijzigDocument(ctx, id, documentUit(fd)), "Gegevens bewaard.");
}

export async function laatVervallenActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return documentHandeling(fd, (ctx, id) => laatVervallen(ctx, id, tekst(fd, "reden")), "Document vervallen. Alle versies blijven bewaard.");
}

export async function opnieuwInGebruikActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return documentHandeling(fd, (ctx, id) => neemOpnieuwInGebruik(ctx, id), "Document opnieuw in gebruik.");
}

/* ---------- Bibliotheek: documentsoorten (stap 6 nazorg) ---------- */

async function soortHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/bibliotheek", "layout");
  revalidatePath("/bedrijfsprofiel");
  return { ok };
}

export async function voegSoortToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return soortHandeling(fd, (ctx) => voegSoortToe(ctx, tekst(fd, "naam")), "Soort toegevoegd.");
}

export async function hernoemSoortActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return soortHandeling(fd, (ctx) => hernoemSoort(ctx, tekst(fd, "code"), tekst(fd, "naam")), "Naam bewaard.");
}

export async function zetSoortActiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const aan = tekst(fd, "actief") === "ja";
  return soortHandeling(fd, (ctx) => zetSoortActief(ctx, tekst(fd, "code"), aan), aan ? "Ingeschakeld." : "Uitgeschakeld.");
}

export async function verplaatsSoortActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const richting = tekst(fd, "richting") === "op" ? "op" : "neer";
  return soortHandeling(fd, (ctx) => verplaatsSoort(ctx, tekst(fd, "code"), richting), "Volgorde gewijzigd.");
}

/* ---------- Acties, GPP en JAP (stap 8) ---------- */

const actieUit = (fd: FormData) => ({
  titel: tekst(fd, "titel"), omschrijving: tekst(fd, "omschrijving"), verantwoordelijke: tekst(fd, "verantwoordelijke"),
  geplandJaar: tekst(fd, "geplandJaar"), codexBoek: tekst(fd, "codexBoek"),
  deadline: tekst(fd, "deadline"), prioriteit: tekst(fd, "prioriteit"), eenheidId: tekst(fd, "eenheidId"), domein: tekst(fd, "domein"),
  middelen: tekst(fd, "middelen"),
});
const planIdsUit = (fd: FormData) => fd.getAll("planIds").map(String).filter(Boolean);

/** Een actie verschijnt in de lijst, de plannen, Mijn taken, het logboek en de persoonsfiche: alles verversen. */
function verversActies(id?: string) {
  revalidatePath("/gpp-jap", "layout");
  revalidatePath("/taken");
  revalidatePath("/logboek", "layout");
  revalidatePath("/bedrijfsprofiel", "layout");
  revalidatePath("/");
  if (id) revalidatePath(`/gpp-jap/acties/${id}`);
}

export async function nieuweActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string; nummer: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await maakActie(ctx, actieUit(fd), { planIds: planIdsUit(fd) });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  redirect(`/gpp-jap/acties/${r.id}`);
}

async function actieHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>, id: string) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  // "itemId": het gedeelde bijlagenformulier (logboek) gebruikt die naam.
  const id = tekst(fd, "actieId") || tekst(fd, "itemId");
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx, id);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies(id);
  return { ok };
}

export async function wijzigActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => wijzigActie(ctx, id, actieUit(fd)), "Gegevens bewaard.");
}

export async function planningBijwerkenActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => werkPlanningBij(ctx, id, {
    verantwoordelijke: tekst(fd, "verantwoordelijke"), deadline: tekst(fd, "deadline"), voortgang: tekst(fd, "voortgang"),
  }), "Bewaard. Overal zichtbaar waar deze actie staat.");
}

export async function volgActieOpActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => volgActieOp(ctx, id, {
    status: tekst(fd, "status"), voortgang: tekst(fd, "voortgang"), uitgevoerdOp: tekst(fd, "uitgevoerdOp"), notitie: tekst(fd, "notitie"),
  }), "Opvolging bewaard.");
}

export async function schrapActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => schrapActie(ctx, id, tekst(fd, "reden")), "Actie geschrapt. Ze blijft zichtbaar met de reden.");
}

export async function wisActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await wisActie(ctx, tekst(fd, "actieId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  redirect("/gpp-jap");
}

export async function neemOpInPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => neemOpInPlan(ctx, id, tekst(fd, "planId")), "Opgenomen in het plan.");
}

export async function haalUitPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => haalUitPlan(ctx, id, tekst(fd, "planId")), "Uit het plan gehaald. De actie zelf blijft bestaan.");
}

export async function actieBijlagenActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, async (ctx, id) => voegActieBijlagenToe(ctx, id, await bijlagenUit(fd)), "Bijlagen toegevoegd.");
}

export async function verwijderActieBijlageActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => verwijderActieBijlage(ctx, id, tekst(fd, "gebruikId")), "Bijlage losgekoppeld. Het bestand zelf blijft bewaard.");
}

/* Intern beschikbaar document */

export async function koppelDocumentActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => koppelDocumentAanActie(ctx, id, tekst(fd, "documentId")), "Document gekoppeld.");
}

export async function ontkoppelDocumentActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx) => ontkoppelDocumentVanActie(ctx, tekst(fd, "koppelingId")), "Document losgekoppeld.");
}

/* Van logboek naar actie */

export async function actieUitLogboekActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string; nummer: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await maakActieUitLogboek(ctx, tekst(fd, "itemId"), actieUit(fd), { bijlagenMee: tekst(fd, "bijlagenMee") === "ja", planIds: planIdsUit(fd) });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  redirect(`/gpp-jap/acties/${r.id}?nieuw=logboek`);
}

export async function koppelAanActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string; nummer: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await koppelLogboekAanActie(ctx, tekst(fd, "itemId"), tekst(fd, "actie"), { bijlagenMee: tekst(fd, "bijlagenMee") === "ja" });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  return { ok: `Gekoppeld aan ${r.nummer}.` };
}

export async function ontkoppelActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await ontkoppelLogboekVanActie(ctx, tekst(fd, "koppelingId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  return { ok: "Ontkoppeld. De bronvermelding blijft op de actie bewaard." };
}

/* Plannen */

const planUit = (fd: FormData) => ({
  soort: tekst(fd, "soort"), beginjaar: tekst(fd, "beginjaar"), eindjaar: tekst(fd, "eindjaar"), titel: tekst(fd, "titel"),
  inleiding: tekst(fd, "inleiding"), gppId: tekst(fd, "gppId"),
});

export async function nieuwPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await maakPlan(ctx, planUit(fd));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  redirect(`/gpp-jap/plannen/${r.id}`);
}

async function planHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>, id: string) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  const id = tekst(fd, "planId");
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx, id);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  return { ok };
}

export async function wijzigPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return planHandeling(fd, (ctx, id) => wijzigPlan(ctx, id, planUit(fd)), "Plan bewaard.");
}

export async function stelPlanVastActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return planHandeling(fd, (ctx, id) => stelPlanVast(ctx, id, { vastgesteldOp: tekst(fd, "vastgesteldOp"), vermelding: tekst(fd, "vermelding") }),
    "Plan vastgesteld. De momentopname is bewaard.");
}

export async function nieuweActieInPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return planHandeling(fd, (ctx, id) => maakActie(ctx, actieUit(fd), { planIds: [id] }), "Actie aangemaakt en opgenomen in het plan.");
}

export async function actualiseerGppActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await actualiseerGpp(ctx, tekst(fd, "planId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  redirect(`/gpp-jap/plannen/${r.id}`);
}

export async function neemOverActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const ids = fd.getAll("actieIds").map(String);
  let aantal = 0;
  const staat = await planHandeling(fd, async (ctx, id) => { aantal = await neemOverUitVorigPlan(ctx, id, ids); }, "");
  return staat.fout ? staat : { ok: `${aantal} ${aantal === 1 ? "actie" : "acties"} opgenomen.` };
}

export async function bestaandeActieInPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return planHandeling(fd, (ctx, id) => neemOpInPlan(ctx, tekst(fd, "actieId"), id), "Actie opgenomen in het plan.");
}

/* Domeinen */

async function domeinHandeling(fd: FormData, werk: (ctx: Awaited<ReturnType<typeof contextVoorActie>>) => Promise<unknown>, ok: string): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await werk(ctx);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies();
  return { ok };
}

export async function voegDomeinToeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return domeinHandeling(fd, (ctx) => voegDomeinToe(ctx, tekst(fd, "naam")), "Domein toegevoegd.");
}

export async function hernoemDomeinActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return domeinHandeling(fd, (ctx) => hernoemDomein(ctx, tekst(fd, "code"), tekst(fd, "naam")), "Naam bewaard.");
}

export async function zetDomeinActiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  const aan = tekst(fd, "actief") === "ja";
  return domeinHandeling(fd, (ctx) => zetDomeinActief(ctx, tekst(fd, "code"), aan), aan ? "Ingeschakeld." : "Uitgeschakeld.");
}

/* Evaluatie en vervolg */

export async function evalueerActieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return actieHandeling(fd, (ctx, id) => evalueerActie(ctx, id, { evaluatie: tekst(fd, "evaluatie"), vervolgNodig: tekst(fd, "vervolgNodig") === "ja" }),
    "Evaluatie bewaard.");
}

export async function vervolgactieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { id: string; nummer: string };
  try {
    const ctx = await contextVoorActie(fd);
    r = await maakVervolgactie(ctx, tekst(fd, "actieId"), actieUit(fd), { planIds: planIdsUit(fd) });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  verversActies(tekst(fd, "actieId"));
  return { ok: `Vervolgactie ${r.nummer} aangemaakt en gekoppeld.` };
}
