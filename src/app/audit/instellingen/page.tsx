import Link from "next/link";
import { actiefBedrijf } from "@/kern/sessie";
import { heeftRecht } from "@/kern/rechten";
import { lijstEigenEisen } from "@/kern/audit";
import { BOEK_CODES, boekNaam, MAX_ACTIE_TITEL, MAX_ACTIE_TOELICHTING, MAX_CATEGORIE, MAX_EIS, MAX_VERWIJZING } from "@/kern/audit-regels";
import { nieuweEigenEisActie, wijzigEigenEisActie, zetEigenEisActiefActie } from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { AuditTabs } from "@/components/Audit";

type Eis = Awaited<ReturnType<typeof lijstEigenEisen>>[number];

function EisVelden({ e }: { e?: Eis }) {
  return (
    <>
      <label>Boek
        <select name="boek" defaultValue={e?.boek ?? "andere"}>
          {BOEK_CODES.map((c) => <option key={c} value={c}>{boekNaam(c)}</option>)}
        </select>
      </label>
      <label>Verwijzing (optioneel)<input name="verwijzing" maxLength={MAX_VERWIJZING} defaultValue={e?.verwijzing ?? ""} placeholder="Bv. intern reglement art. 4" /></label>
      <label>Onderwerp <span className="verplicht">(verplicht)</span><input name="categorie" required maxLength={MAX_CATEGORIE} defaultValue={e?.categorie ?? ""} /></label>
      <label>Eis <span className="verplicht">(verplicht)</span><textarea name="eis" rows={3} required maxLength={MAX_EIS} defaultValue={e?.eis ?? ""} /></label>
      <label>Actievoorstel bij NOK (optioneel)<input name="actieTitel" maxLength={MAX_ACTIE_TITEL} defaultValue={e?.actieTitel ?? ""} /></label>
      <label>Toelichting bij het actievoorstel (optioneel)<textarea name="actieToelichting" rows={2} maxLength={MAX_ACTIE_TOELICHTING} defaultValue={e?.actieToelichting ?? ""} /></label>
    </>
  );
}

/** Eigen eisen per bedrijf (BESLIST Rob, antwoord 4): komen naast de centrale checklijst in elke volgende audit. */
export default async function AuditInstellingen() {
  const ctx = await actiefBedrijf();
  if (!heeftRecht(ctx, "audit.instellingen")) return <GeenToegangMelding tekst="Enkel een admin kan de instellingen van de interne audit wijzigen." />;
  const eisen = await lijstEigenEisen(ctx);
  const b = ctx.bedrijf.id;
  return (
    <>
      <h1>Interne audit: instellingen</h1>
      <AuditTabs actief="instellingen" />
      <p className="geen-print"><Link href="/audit">← Interne audit</Link></p>
      <h2>Eigen eisen van {ctx.bedrijf.naam}</h2>
      <p className="uitleg">Eisen die niet in de centrale KIS-checklijst staan, bv. uit een eigen beleid of een klanteneis. Ze verschijnen meteen in het concept
        van de volgende audit en in elke audit daarna. Een eis uitschakelen haalt ze uit het concept; in afgesloten audits blijft ze bewaard.
        Een geopende audit verandert niet meer mee.</p>
      {eisen.length === 0 ? <p className="melding">Nog geen eigen eisen.</p> : eisen.map((e) => (
        <details key={e.id} className="vak">
          <summary>{e.actief ? "" : "(uitgeschakeld) "}{boekNaam(e.boek)} · {e.categorie}</summary>
          <p className="vrije-tekst">{e.eis}</p>
          <ActieFormulier actie={wijzigEigenEisActie} knop="Bewaren" behoudInvoer>
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="eisId" value={e.id} />
            <EisVelden e={e} />
          </ActieFormulier>
          <ActieFormulier actie={zetEigenEisActiefActie} knop={e.actief ? "Uitschakelen" : "Opnieuw inschakelen"} className="formulier-rij">
            <input type="hidden" name="bedrijfId" value={b} />
            <input type="hidden" name="eisId" value={e.id} />
            <input type="hidden" name="actief" value={e.actief ? "uit" : "aan"} />
          </ActieFormulier>
        </details>
      ))}
      <section className="vak vak-invoer">
        <h2>Eigen eis toevoegen</h2>
        <ActieFormulier actie={nieuweEigenEisActie} knop="Toevoegen">
          <input type="hidden" name="bedrijfId" value={b} />
          <EisVelden />
        </ActieFormulier>
      </section>
    </>
  );
}
