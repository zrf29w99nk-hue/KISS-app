"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { contextVoorActie, foutBoodschap, huidigeGebruiker } from "@/kern/sessie";
import {
  beoordeelEis, bevestigVorigResultaat, heropenAudit, koppelActieAanEis, koppelDocumentAanEis, koppelLogboekAanEis, maakActieUitEis, maakEigenEis,
  neemAuditActiesOpInPlan, ontkoppelVanEis, openAudit, sluitAuditAf, startAudit, verwijderVrijeVaststelling, voegVrijeVaststellingToe,
  wijzigAuditGegevens, wijzigEigenEis, zetEigenEisActief,
} from "@/kern/audit";
import {
  nieuweChecklijstVersie, publiceerChecklijstVersie, verwijderChecklijstEis, verwijderConceptVersie, voegChecklijstEisToe, wijzigChecklijstEis,
  wijzigChecklijstVersie,
} from "@/kern/checklijst";
import type { ActieStaat } from "@/app/acties";

const tekst = (fd: FormData, veld: string) => String(fd.get(veld) ?? "");
type Ctx = Awaited<ReturnType<typeof contextVoorActie>>;

/** Een audit raakt ook acties, plannen, logboek en bibliotheek: alles verversen. */
function ververs(auditId?: string) {
  revalidatePath("/audit", "layout");
  revalidatePath("/gpp-jap", "layout");
  revalidatePath("/taken");
  revalidatePath("/logboek", "layout");
  revalidatePath("/bedrijfsprofiel", "layout");
  revalidatePath("/");
  if (auditId) revalidatePath(`/audit/${auditId}`);
}

async function handeling(fd: FormData, werk: (ctx: Ctx) => Promise<unknown>, ok: string | ((r: unknown) => string)): Promise<ActieStaat> {
  let r: unknown;
  try {
    const ctx = await contextVoorActie(fd);
    r = await werk(ctx);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs(tekst(fd, "auditId") || undefined);
  return { ok: typeof ok === "function" ? ok(r) : ok };
}

const eisUit = (fd: FormData) => ({
  boek: tekst(fd, "boek"), verwijzing: tekst(fd, "verwijzing"), categorie: tekst(fd, "categorie"), eis: tekst(fd, "eis"),
  actieTitel: tekst(fd, "actieTitel"), actieToelichting: tekst(fd, "actieToelichting"),
});

/* ---------- Cyclus ---------- */

export async function startAuditActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let id: string;
  try {
    const ctx = await contextVoorActie(fd);
    id = (await startAudit(ctx, tekst(fd, "soort") || "compliance", tekst(fd, "titel"))).id;
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs();
  redirect(`/audit/${id}`);
}

export async function wijzigAuditActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => wijzigAuditGegevens(ctx, tekst(fd, "auditId"), {
    titel: tekst(fd, "titel"), auditoren: tekst(fd, "auditoren"), omvang: tekst(fd, "omvang"), gppId: tekst(fd, "gppId"), japId: tekst(fd, "japId"),
  }), "Gegevens bewaard.");
}

export async function openAuditActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => openAudit(ctx, tekst(fd, "auditId")), "Audit geopend. Je kan nu beoordelen.");
}

export async function sluitAuditAfActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let r: { versie: number; opvolgerId: string | null };
  try {
    const ctx = await contextVoorActie(fd);
    r = await sluitAuditAf(ctx, tekst(fd, "auditId"), { afgeslotenOp: tekst(fd, "afgeslotenOp"), vermelding: tekst(fd, "vermelding") });
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs(tekst(fd, "auditId"));
  return { ok: `Afgesloten (versie ${r.versie}). Het concept voor de volgende audit staat klaar.` };
}

export async function heropenAuditActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => heropenAudit(ctx, tekst(fd, "auditId"), tekst(fd, "reden")), "Audit heropend. Sluit ze opnieuw af na je aanpassing.");
}

/* ---------- Beoordelen ---------- */

export async function beoordeelActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => beoordeelEis(ctx, tekst(fd, "vraagId"), { resultaat: tekst(fd, "resultaat"), vaststelling: tekst(fd, "vaststelling") }), "Beoordeling bewaard.");
}

export async function bevestigVorigeActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => bevestigVorigResultaat(ctx, tekst(fd, "auditId"), { vraagId: tekst(fd, "vraagId") || undefined, boek: tekst(fd, "boek") || undefined }),
    (n) => n === 0 ? "Geen eisen om te bevestigen." : `${n} ${n === 1 ? "eis" : "eisen"} bevestigd met het vorige resultaat.`);
}

export async function vrijeVaststellingActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => voegVrijeVaststellingToe(ctx, tekst(fd, "auditId"), { ...eisUit(fd), resultaat: tekst(fd, "resultaat"), vaststelling: tekst(fd, "vaststelling") }),
    "Vaststelling toegevoegd.");
}

export async function verwijderVrijeVaststellingActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const ctx = await contextVoorActie(fd);
    await verwijderVrijeVaststelling(ctx, tekst(fd, "vraagId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  ververs(tekst(fd, "auditId"));
  redirect(`/audit/${tekst(fd, "auditId")}`);
}

/* ---------- Koppelingen ---------- */

export async function actieUitEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => maakActieUitEis(ctx, tekst(fd, "vraagId"), {
    titel: tekst(fd, "titel"), omschrijving: tekst(fd, "omschrijving"), verantwoordelijke: tekst(fd, "verantwoordelijke"),
    geplandJaar: tekst(fd, "geplandJaar"), codexBoek: tekst(fd, "codexBoek"), deadline: tekst(fd, "deadline"), prioriteit: tekst(fd, "prioriteit"),
    eenheidId: tekst(fd, "eenheidId"), domein: tekst(fd, "domein"), middelen: tekst(fd, "middelen"),
  }, { planIds: fd.getAll("planIds").map(String).filter(Boolean) }), (r) => `Actie ${(r as { nummer: string }).nummer} aangemaakt en gekoppeld.`);
}

export async function koppelActieAanEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => koppelActieAanEis(ctx, tekst(fd, "vraagId"), tekst(fd, "actie")), (r) => `Gekoppeld aan ${(r as { nummer: string }).nummer}.`);
}

export async function ontkoppelEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => ontkoppelVanEis(ctx, tekst(fd, "koppelingId")), "Losgekoppeld.");
}

export async function koppelDocumentAanEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => koppelDocumentAanEis(ctx, tekst(fd, "vraagId"), tekst(fd, "documentId")), "Document gekoppeld.");
}

export async function koppelLogboekAanEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => koppelLogboekAanEis(ctx, tekst(fd, "vraagId"), tekst(fd, "nummer")), "Logboekitem gekoppeld.");
}

export async function auditActiesInPlanActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => neemAuditActiesOpInPlan(ctx, tekst(fd, "planId"), fd.getAll("actieIds").map(String).filter(Boolean)),
    (n) => `${n} ${n === 1 ? "actie" : "acties"} opgenomen in het plan.`);
}

/* ---------- Eigen eisen (admin) ---------- */

export async function nieuweEigenEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => maakEigenEis(ctx, eisUit(fd)), "Eigen eis toegevoegd. Ze staat meteen in het concept van de volgende audit.");
}

export async function wijzigEigenEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => wijzigEigenEis(ctx, tekst(fd, "eisId"), eisUit(fd)), "Eigen eis bewaard.");
}

export async function zetEigenEisActiefActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return handeling(fd, (ctx) => zetEigenEisActief(ctx, tekst(fd, "eisId"), tekst(fd, "actief") === "aan"), "Bewaard.");
}

/* ---------- Centrale checklijst (KIS-beheer) ---------- */

async function beheer(werk: (gebruikerId: string) => Promise<unknown>, ok: string, pad = "/beheer/checklijst"): Promise<ActieStaat> {
  try {
    const g = await huidigeGebruiker();
    await werk(g.id);
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath(pad, "layout");
  return { ok };
}

export async function nieuweChecklijstVersieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  let id: string;
  try {
    const g = await huidigeGebruiker();
    id = (await nieuweChecklijstVersie(g.id, tekst(fd, "soort") || "compliance")).id;
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/beheer/checklijst", "layout");
  redirect(`/beheer/checklijst/${id}`);
}

export async function wijzigChecklijstVersieActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return beheer((g) => wijzigChecklijstVersie(g, tekst(fd, "versieId"), { titel: tekst(fd, "titel"), toelichting: tekst(fd, "toelichting") }), "Bewaard.");
}

export async function publiceerChecklijstActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return beheer((g) => publiceerChecklijstVersie(g, tekst(fd, "versieId")), "Gepubliceerd. De concepten van alle bedrijven volgen deze versie.");
}

export async function verwijderChecklijstConceptActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  try {
    const g = await huidigeGebruiker();
    await verwijderConceptVersie(g.id, tekst(fd, "versieId"));
  } catch (e) { return { fout: foutBoodschap(e) }; }
  revalidatePath("/beheer/checklijst", "layout");
  redirect("/beheer/checklijst");
}

export async function nieuweChecklijstEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return beheer((g) => voegChecklijstEisToe(g, tekst(fd, "versieId"), { ...eisUit(fd), code: tekst(fd, "code"), volgorde: tekst(fd, "volgorde") }), "Eis toegevoegd.");
}

export async function wijzigChecklijstEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return beheer((g) => wijzigChecklijstEis(g, tekst(fd, "eisId"), { ...eisUit(fd), volgorde: tekst(fd, "volgorde") }), "Eis bewaard.");
}

export async function verwijderChecklijstEisActie(_: ActieStaat | null, fd: FormData): Promise<ActieStaat> {
  return beheer((g) => verwijderChecklijstEis(g, tekst(fd, "eisId")), "Eis verwijderd uit deze conceptversie.");
}
