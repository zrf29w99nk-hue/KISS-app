/**
 * Jaarcijfers van het logboek, berekend uit de inhoudelijke historiek
 * (logboek_gebeurtenis), nooit uit de huidige toestand. Zonder databank, zodat
 * de definities met een vaste testset gecontroleerd kunnen worden.
 *
 * Definities voor jaar J (Belgische tijd), VOORSTEL uit het fundamentdocument
 * §2, aangevuld in stap 4. Te bevestigen door Rob:
 *
 * 1. Nieuwe registraties: items die in J werden ingevoerd (ook als ze later
 *    verwijderd werden, zodat een afgesloten jaar niet achteraf verandert).
 * 2. Verwerkte registraties: items die in J VOOR HET EERST de status Verwerkt
 *    kregen, ongeacht het registratiejaar. Heropenen en opnieuw verwerken telt
 *    niet dubbel.
 * 3. Onverwerkt op 31/12: items ingevoerd tot en met 31/12/J, op 31/12/J niet
 *    verwijderd en zonder status Verwerkt, gearchiveerd of niet. Zo kan
 *    archiveren de achterstand niet laten verdwijnen. Voor het lopende jaar:
 *    de toestand nu.
 *    - waarvan gearchiveerd: het deel daarvan dat op 31/12/J in het archief zat.
 * 4. Onverwerkt gearchiveerd: items die in J gearchiveerd werden terwijl ze
 *    niet Verwerkt waren (elk item één keer, ook als het meermaals werd
 *    gearchiveerd), met de opsplitsing automatisch / handmatig.
 * 5. Verwijderd: items die op 31/12/J verwijderd waren en waarvan de
 *    verwijdering in J gebeurde. Apart getoond, zodat niets ongemerkt verdwijnt.
 */

export interface JaarGebeurtenis {
  logboekitemId: string;
  soort: string;
  /** Kalenderjaar van het tijdstip in Belgische tijd. */
  jaar: number;
  statusNa: string;
  /** Enkel bij "gearchiveerd". */
  automatisch?: boolean;
}

export interface Jaarcijfers {
  jaar: number;
  nieuw: number;
  verwerkt: number;
  onverwerktEinde: number;
  onverwerktEindeGearchiveerd: number;
  onverwerktGearchiveerd: number;
  onverwerktGearchiveerdAutomatisch: number;
  onverwerktGearchiveerdHandmatig: number;
  verwijderd: number;
}

interface Toestand { status: string; gearchiveerd: boolean; verwijderd: boolean; verwijderdIn: number | null }

/**
 * Berekent de jaarcijfers. De gebeurtenissen moeten in chronologische
 * volgorde staan (tijdstip, dan volgnummer), zoals de databank ze teruggeeft.
 */
export function berekenJaarcijfers(gebeurtenissen: readonly JaarGebeurtenis[], jaar: number): Jaarcijfers {
  const toestand = new Map<string, Toestand>();
  const eersteVerwerkt = new Map<string, number>();
  const gearchiveerdOnverwerkt = new Set<string>();
  const automatisch = new Set<string>();
  const handmatig = new Set<string>();
  let nieuw = 0;

  for (const g of gebeurtenissen) {
    if (g.jaar > jaar) continue;
    if (g.soort === "aangemaakt") {
      toestand.set(g.logboekitemId, { status: g.statusNa, gearchiveerd: false, verwijderd: false, verwijderdIn: null });
      if (g.jaar === jaar) nieuw++;
      continue;
    }
    const t = toestand.get(g.logboekitemId);
    if (!t) continue; // gebeurtenis zonder registratie: kan niet, voor de zekerheid genegeerd
    t.status = g.statusNa;
    if (g.statusNa === "verwerkt" && !eersteVerwerkt.has(g.logboekitemId)) eersteVerwerkt.set(g.logboekitemId, g.jaar);
    switch (g.soort) {
      case "gearchiveerd":
        t.gearchiveerd = true;
        if (g.jaar === jaar && g.statusNa !== "verwerkt") {
          gearchiveerdOnverwerkt.add(g.logboekitemId);
          (g.automatisch ? automatisch : handmatig).add(g.logboekitemId);
        }
        break;
      case "hersteld": t.gearchiveerd = false; break;
      case "verwijderd": t.verwijderd = true; t.verwijderdIn = g.jaar; break;
      case "verwijdering_ongedaan": t.verwijderd = false; t.verwijderdIn = null; break;
    }
  }

  let verwerkt = 0;
  for (const j of eersteVerwerkt.values()) if (j === jaar) verwerkt++;
  let onverwerktEinde = 0, onverwerktEindeGearchiveerd = 0, verwijderd = 0;
  for (const t of toestand.values()) {
    if (t.verwijderd) {
      if (t.verwijderdIn === jaar) verwijderd++;
      continue;
    }
    if (t.status !== "verwerkt") {
      onverwerktEinde++;
      if (t.gearchiveerd) onverwerktEindeGearchiveerd++;
    }
  }
  return {
    jaar, nieuw, verwerkt, onverwerktEinde, onverwerktEindeGearchiveerd,
    onverwerktGearchiveerd: gearchiveerdOnverwerkt.size,
    onverwerktGearchiveerdAutomatisch: automatisch.size,
    onverwerktGearchiveerdHandmatig: handmatig.size,
    verwijderd,
  };
}
