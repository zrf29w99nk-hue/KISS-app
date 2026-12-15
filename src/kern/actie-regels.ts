/**
 * Acties, GPP en JAP (stap 8): regels zonder databank, ook bruikbaar in schermcode.
 *
 * BESLIST door Rob (2026-12-14):
 * - Een actie bestaat één keer; GPP en JAP verwijzen ernaar.
 * - Losse acties (zonder plan) mogen.
 * - Statussen Open, In uitvoering, Uitgevoerd, Geschrapt + voortgang in %.
 * - GPP-periode vrij, hoogstens één GPP per periode en één JAP per jaar.
 * - De verantwoordelijke volgt de eigen actie op als taak (Mijn taken).
 * - Een plan zonder vaststelling is altijd "Concept – niet bevestigd".
 * - Wissen enkel bij een vergissing binnen 24 uur, anders schrappen met reden.
 */
import { KisFout } from "./fouten";

export const ACTIE_STATUSSEN = ["open", "in_uitvoering", "uitgevoerd", "geschrapt"] as const;
export type ActieStatus = (typeof ACTIE_STATUSSEN)[number];

export const ACTIE_STATUS_NAMEN: Record<ActieStatus, string> = {
  open: "Open",
  in_uitvoering: "In uitvoering",
  uitgevoerd: "Uitgevoerd",
  geschrapt: "Geschrapt",
};

/** Statussen die de verantwoordelijke zelf mag kiezen bij de opvolging (geen Geschrapt). */
export const OPVOLG_STATUSSEN: readonly ActieStatus[] = ["open", "in_uitvoering", "uitgevoerd"];

export const PRIORITEITEN = ["hoog", "middel", "laag"] as const;
export type Prioriteit = (typeof PRIORITEITEN)[number];
export const PRIORITEIT_NAMEN: Record<Prioriteit, string> = { hoog: "Hoog", middel: "Middel", laag: "Laag" };

export const PLAN_SOORTEN = ["gpp", "jap"] as const;
export type PlanSoort = (typeof PLAN_SOORTEN)[number];
export const PLAN_SOORT_NAMEN: Record<PlanSoort, string> = { gpp: "Globaal preventieplan", jap: "Jaaractieplan" };
export const PLAN_SOORT_KORT: Record<PlanSoort, string> = { gpp: "GPP", jap: "JAP" };

/** Hulptekst, geen regel. TE VALIDEREN door de preventieadviseur. */
export const GPP_HULPTEKST = "Een GPP loopt over 5 jaar. Elk jaar actualiseer je het: het nieuwe GPP begint een jaar later en kijkt opnieuw 5 jaar vooruit. Niet-uitgevoerde acties neem je mee over.";
/** Looptijd van een GPP in jaren (beslist door Rob, 2026-12-15). */
export const GPP_JAREN = 5;

export const MAX_TITEL = 200;
export const MAX_OMSCHRIJVING = 10000;
export const MAX_MIDDELEN = 2000;
export const MAX_NOTITIE = 1000;
export const MAX_REDEN = 1000;
export const MAX_INLEIDING = 20000;
export const MAX_VERMELDING = 1000;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isActieStatus(x: unknown): x is ActieStatus {
  return typeof x === "string" && (ACTIE_STATUSSEN as readonly string[]).includes(x);
}

export function actieNummer(a: { jaar: number; volgnummer: number }): string {
  return `ACT-${a.jaar}-${String(a.volgnummer).padStart(4, "0")}`;
}

/** Leest "ACT-2026-0007" (of "act-2026-7"). Geeft null als het geen actienummer is. */
export function leesActieNummer(t: string): { jaar: number; volgnummer: number } | null {
  const m = /^\s*ACT-(\d{4})-(\d{1,6})\s*$/i.exec(t ?? "");
  return m ? { jaar: Number(m[1]), volgnummer: Number(m[2]) } : null;
}

export function planNaam(p: { soort: string; beginjaar: number; eindjaar: number }): string {
  const kort = PLAN_SOORT_KORT[p.soort as PlanSoort] ?? p.soort.toUpperCase();
  return p.soort === "jap" || p.beginjaar === p.eindjaar ? `${kort} ${p.beginjaar}` : `${kort} ${p.beginjaar}–${p.eindjaar}`;
}

const tekstOfNull = (t: string | null | undefined, max: number, veld: string): string | null => {
  const x = (t ?? "").replace(/\r\n/g, "\n").trim();
  if (x.length > max) throw new KisFout(`${veld} is te lang (maximaal ${max} tekens).`);
  return x || null;
};

/** Datum "jjjj-mm-dd" of leeg. */
export function leesDatum(t: string | null | undefined, veld: string): string | null {
  const x = (t ?? "").trim();
  if (!x) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || Number.isNaN(Date.parse(`${x}T00:00:00Z`))) throw new KisFout(`${veld}: geen geldige datum.`);
  const jaar = Number(x.slice(0, 4));
  if (jaar < 2000 || jaar > 2100) throw new KisFout(`${veld}: kies een datum tussen 2000 en 2100.`);
  return x;
}

export interface ActieInvoer {
  titel: string;
  omschrijving?: string | null;
  verantwoordelijkeId?: string | null;
  deadline?: string | null;
  prioriteit?: string | null;
  eenheidId?: string | null;
  domein?: string | null;
  middelen?: string | null;
}

export interface GecontroleerdeActie {
  titel: string;
  omschrijving: string | null;
  verantwoordelijkeId: string | null;
  deadline: string | null;
  prioriteit: Prioriteit | null;
  eenheidId: string | null;
  domein: string | null;
  middelen: string | null;
}

function leesId(x: string | null | undefined, veld: string): string | null {
  const t = (x ?? "").trim();
  if (!t) return null;
  if (!UUID.test(t)) throw new KisFout(`Ongeldige keuze voor ${veld}.`);
  return t;
}

/** Controle van de invoer. Enkel de titel is verplicht. */
export function controleerActie(i: ActieInvoer): GecontroleerdeActie {
  const titel = (i.titel ?? "").replace(/\s+/g, " ").trim();
  if (!titel) throw new KisFout("Geef de actie een titel.");
  if (titel.length > MAX_TITEL) throw new KisFout(`De titel is te lang (maximaal ${MAX_TITEL} tekens).`);
  const p = (i.prioriteit ?? "").trim();
  if (p && !(PRIORITEITEN as readonly string[]).includes(p)) throw new KisFout("Onbekende prioriteit.");
  const d = (i.domein ?? "").trim();
  if (d && !/^[a-z0-9_]{1,40}$/.test(d)) throw new KisFout("Onbekend domein.");
  return {
    titel,
    omschrijving: tekstOfNull(i.omschrijving, MAX_OMSCHRIJVING, "De omschrijving"),
    verantwoordelijkeId: leesId(i.verantwoordelijkeId, "de verantwoordelijke"),
    deadline: leesDatum(i.deadline, "Deadline"),
    prioriteit: (p || null) as Prioriteit | null,
    eenheidId: leesId(i.eenheidId, "vestiging of afdeling"),
    domein: d || null,
    middelen: tekstOfNull(i.middelen, MAX_MIDDELEN, "De geraamde middelen"),
  };
}

export function controleerNotitie(t: string | null | undefined): string {
  return tekstOfNull(t, MAX_NOTITIE, "De notitie") ?? "";
}

export function controleerReden(t: string | null | undefined): string {
  const r = tekstOfNull(t, MAX_REDEN, "De reden");
  if (!r) throw new KisFout("Geef een reden om de actie te schrappen.");
  return r;
}

export function controleerVoortgang(x: string | number | null | undefined): number {
  const n = typeof x === "number" ? x : Number(String(x ?? "").replace("%", "").trim() || "0");
  if (!Number.isInteger(n) || n < 0 || n > 100) throw new KisFout("De voortgang is een geheel getal van 0 tot 100.");
  return n;
}

/** Planning onvolledig: geen verantwoordelijke of geen deadline (voor een lopende actie). */
export function planningOnvolledig(a: { status: string; verantwoordelijkeId: string | null; deadline: string | null }): boolean {
  return (a.status === "open" || a.status === "in_uitvoering") && (!a.verantwoordelijkeId || !a.deadline);
}

/** Deadline verstreken voor een lopende actie (datum als jjjj-mm-dd, vandaag in Belgische tijd). */
export function deadlineVerstreken(a: { status: string; deadline: string | null }, vandaag: string): boolean {
  return (a.status === "open" || a.status === "in_uitvoering") && !!a.deadline && a.deadline < vandaag;
}

/**
 * Achterstallig: nog lopend en de oorspronkelijke (of huidige) deadline is
 * verstreken. Blijft zichtbaar als de deadline later verschoven werd of de
 * actie in een nieuw plan overgenomen werd.
 */
export function achterstallig(a: { status: string; deadline: string | null; eersteDeadline: string | null }, vandaag: string): boolean {
  if (a.status !== "open" && a.status !== "in_uitvoering") return false;
  const vroegste = [a.eersteDeadline, a.deadline].filter((d): d is string => !!d).sort()[0];
  return !!vroegste && vroegste < vandaag;
}

export function vandaagInBelgie(nu = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit" }).format(nu);
}

export interface PlanInvoer {
  soort: string;
  beginjaar: string | number;
  eindjaar?: string | number | null;
  titel?: string | null;
  inleiding?: string | null;
  gppId?: string | null;
}

export function controleerPlan(i: PlanInvoer, opties: { soortVast?: PlanSoort } = {}) {
  const soort = (opties.soortVast ?? i.soort) as PlanSoort;
  if (!(PLAN_SOORTEN as readonly string[]).includes(soort)) throw new KisFout("Kies GPP of JAP.");
  const begin = Number(i.beginjaar);
  const eind = soort === "jap" ? begin : begin + GPP_JAREN - 1;
  if (!Number.isInteger(begin) || begin < 2000 || begin > 2100) throw new KisFout("Geef een geldig beginjaar.");
  if (!Number.isInteger(eind) || eind < begin) throw new KisFout("Het eindjaar ligt vóór het beginjaar.");
  const standaard = planNaam({ soort, beginjaar: begin, eindjaar: eind });
  const titel = (i.titel ?? "").replace(/\s+/g, " ").trim() || standaard;
  if (titel.length > MAX_TITEL) throw new KisFout(`De titel is te lang (maximaal ${MAX_TITEL} tekens).`);
  return {
    soort, beginjaar: begin, eindjaar: eind, titel,
    inleiding: tekstOfNull(i.inleiding, MAX_INLEIDING, "De inleiding"),
    gppId: soort === "jap" ? leesId(i.gppId, "het GPP") : null,
  };
}

/* ---------------- Vaststelling en verschil ---------------- */

export interface MomentActie {
  id: string;
  nummer: string;
  titel: string;
  verantwoordelijke_id: string | null;
  verantwoordelijke: string | null;
  deadline: string | null;
  prioriteit: string | null;
  status: string;
  voortgang: number;
  domein: string | null;
  eenheid: string | null;
}

export interface Momentopname {
  plan: { soort: string; titel: string; inleiding: string | null; beginjaar: number; eindjaar: number };
  acties: MomentActie[];
}

/** Velden waarvan een wijziging na vaststelling getoond wordt. Voortgang en status horen bij de opvolging, niet bij het plan. */
const PLANVELDEN: { veld: keyof MomentActie; naam: string }[] = [
  { veld: "titel", naam: "titel" },
  { veld: "verantwoordelijke_id", naam: "verantwoordelijke" },
  { veld: "deadline", naam: "deadline" },
  { veld: "prioriteit", naam: "prioriteit" },
];

export interface PlanVerschil {
  toegevoegd: MomentActie[];
  weggehaald: MomentActie[];
  gewijzigd: { actie: MomentActie; velden: string[] }[];
  planGewijzigd: boolean;
}

/**
 * Verschil tussen de laatste vaststelling en de huidige inhoud. Voortgang en
 * status (opvolging) tellen niet als wijziging van het plan; titel,
 * verantwoordelijke, deadline en prioriteit, toevoegen en weghalen wel.
 */
export function planVerschil(vast: Momentopname, nu: Momentopname): PlanVerschil {
  const oud = new Map(vast.acties.map((a) => [a.id, a]));
  const nieuw = new Map(nu.acties.map((a) => [a.id, a]));
  const gewijzigd: PlanVerschil["gewijzigd"] = [];
  for (const a of nu.acties) {
    const o = oud.get(a.id);
    if (!o) continue;
    const velden = PLANVELDEN.filter((v) => (o[v.veld] ?? null) !== (a[v.veld] ?? null)).map((v) => v.naam);
    if (velden.length) gewijzigd.push({ actie: a, velden });
  }
  const p = (x: Momentopname["plan"]) => [x.titel, x.inleiding ?? "", x.beginjaar, x.eindjaar].join("|");
  return {
    toegevoegd: nu.acties.filter((a) => !oud.has(a.id)),
    weggehaald: vast.acties.filter((a) => !nieuw.has(a.id)),
    gewijzigd,
    planGewijzigd: p(vast.plan) !== p(nu.plan),
  };
}

export function heeftVerschil(v: PlanVerschil): boolean {
  return v.planGewijzigd || v.toegevoegd.length > 0 || v.weggehaald.length > 0 || v.gewijzigd.length > 0;
}

export type PlanStatus = "concept" | "vastgesteld" | "gewijzigd";

export const PLAN_STATUS_NAMEN: Record<PlanStatus, string> = {
  concept: "Concept – niet bevestigd",
  vastgesteld: "Vastgesteld",
  gewijzigd: "Gewijzigd na vaststelling – niet bevestigd",
};

export function planStatus(vast: Momentopname | null, nu: Momentopname): PlanStatus {
  if (!vast) return "concept";
  return heeftVerschil(planVerschil(vast, nu)) ? "gewijzigd" : "vastgesteld";
}

/** Leesbare veldnamen voor de historiek van een actie. */
export const ACTIE_VELD_NAMEN: Record<string, string> = {
  titel: "titel",
  omschrijving: "omschrijving",
  verantwoordelijke_id: "verantwoordelijke",
  deadline: "deadline",
  prioriteit: "prioriteit",
  eenheid_id: "vestiging of afdeling",
  domein: "domein",
  middelen: "geraamde middelen",
  status: "status",
  voortgang: "voortgang",
  uitgevoerd_op: "uitgevoerd op",
  geschrapt_reden: "reden van schrappen",
  evaluatie: "evaluatie",
  vervolg_nodig: "vervolg nodig",
};

export const ACTIE_GEBEURTENIS_NAMEN: Record<string, string> = {
  aangemaakt: "Aangemaakt",
  gewijzigd: "Gewijzigd",
  notitie: "Notitie",
  in_plan: "Opgenomen in plan",
  uit_plan: "Uit plan gehaald",
  gekoppeld: "Gekoppeld",
  ontkoppeld: "Ontkoppeld",
  verwijderd: "Gewist",
};

/* ---------------- Evaluatie (antwoord Rob op vraag 7, 14/12/2026) ---------------- */

export const MAX_EVALUATIE = 2000;

export type Effectiviteit = "doeltreffend_afgeleid" | "vervolg_nodig";

export const EFFECTIVITEIT_NAMEN: Record<Effectiviteit, string> = {
  doeltreffend_afgeleid: "Doeltreffend (afgeleid)",
  vervolg_nodig: "Vervolg nodig",
};

export const EFFECTIVITEIT_UITLEG: Record<Effectiviteit, string> = {
  doeltreffend_afgeleid: "Afgeleid door KIS: uitgevoerd en geen vervolgmaatregel. Geen uitdrukkelijk oordeel. Kan later meegenomen worden in de directiebeoordeling.",
  vervolg_nodig: "Bij de evaluatie werd een vervolg aangeduid of er hangt een vervolgactie aan deze actie.",
};

/**
 * Uitgevoerd en geen vervolg (geen vinkje "vervolg nodig" en geen
 * vervolgactie) = doeltreffend, AFGELEID (BESLIST door Rob). Een lopende of
 * geschrapte actie krijgt geen oordeel.
 */
export function effectiviteit(a: { status: string; vervolgNodig: boolean }, aantalVervolgacties: number): Effectiviteit | null {
  if (a.status !== "uitgevoerd") return null;
  return a.vervolgNodig || aantalVervolgacties > 0 ? "vervolg_nodig" : "doeltreffend_afgeleid";
}
