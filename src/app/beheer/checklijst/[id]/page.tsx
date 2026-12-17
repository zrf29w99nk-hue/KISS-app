import Link from "next/link";
import { notFound } from "next/navigation";
import { huidigeGebruiker } from "@/kern/sessie";
import { GeenToegang } from "@/kern/toegang";
import { haalChecklijstVersie } from "@/kern/checklijst";
import { BOEK_CODES, boekNaam, MAX_ACTIE_TITEL, MAX_ACTIE_TOELICHTING, MAX_CATEGORIE, MAX_EIS, MAX_VERWIJZING } from "@/kern/audit-regels";
import {
  nieuweChecklijstEisActie, publiceerChecklijstActie, verwijderChecklijstConceptActie, verwijderChecklijstEisActie, wijzigChecklijstEisActie,
  wijzigChecklijstVersieActie,
} from "@/app/audit-acties";
import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import { tijd } from "@/components/LogboekLijst";

type Versie = NonNullable<Awaited<ReturnType<typeof haalChecklijstVersie>>>;
type Eis = Versie["eisen"][number];

function EisVelden({ e }: { e?: Eis }) {
  return (
    <>
      <label>Boek
        <select name="boek" defaultValue={e?.boek ?? "I"}>
          {BOEK_CODES.map((c) => <option key={c} value={c}>{boekNaam(c)}</option>)}
        </select>
      </label>
      <label>Verwijzing<input name="verwijzing" maxLength={MAX_VERWIJZING} defaultValue={e?.verwijzing ?? ""} /></label>
      <label>Onderwerp <span className="verplicht">(verplicht)</span><input name="categorie" required maxLength={MAX_CATEGORIE} defaultValue={e?.categorie ?? ""} /></label>
      <label>Eis <span className="verplicht">(verplicht)</span><textarea name="eis" rows={3} required maxLength={MAX_EIS} defaultValue={e?.eis ?? ""} /></label>
      <label>Actievoorstel<input name="actieTitel" maxLength={MAX_ACTIE_TITEL} defaultValue={e?.actieTitel ?? ""} /></label>
      <label>Toelichting bij het actievoorstel<textarea name="actieToelichting" rows={3} maxLength={MAX_ACTIE_TOELICHTING} defaultValue={e?.actieToelichting ?? ""} /></label>
      <label>Volgorde<input type="number" name="volgorde" min={1} defaultValue={e?.volgorde ?? ""} /></label>
    </>
  );
}

export default async function ChecklijstVersie({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = await huidigeGebruiker();
  let v;
  try {
    v = await haalChecklijstVersie(g.id, id);
  } catch (e) {
    if (e instanceof GeenToegang) return <GeenToegangMelding tekst="Enkel een KIS-beheerder kan deze pagina openen." />;
    throw e;
  }
  if (!v) notFound();
  const concept = v.status === "concept";
  const boeken = BOEK_CODES.filter((c) => v.eisen.some((e) => e.boek === c));
  return (
    <>
      <p className="geen-print"><Link href="/beheer/checklijst">← Alle versies</Link></p>
      <h1>Checklijst versie {v.versie} · {v.titel}</h1>
      <p><span className={`status ${concept ? "status-concept" : "status-vastgesteld"}`}>{concept ? "Concept" : "Gepubliceerd"}</span>
        {v.gepubliceerdOp && <span className="uitleg"> · gepubliceerd {tijd(v.gepubliceerdOp)}</span>} · {v.eisen.length} eisen</p>
      {v.toelichting && <p className="vrije-tekst">{v.toelichting}</p>}

      {concept && (
        <section className="vak geen-print">
          <h2>Conceptversie</h2>
          <ActieFormulier actie={wijzigChecklijstVersieActie} knop="Bewaren" behoudInvoer>
            <input type="hidden" name="versieId" value={v.id} />
            <label>Titel<input name="titel" required maxLength={200} defaultValue={v.titel} /></label>
            <label>Wat is er veranderd (toelichting)<textarea name="toelichting" rows={3} maxLength={5000} defaultValue={v.toelichting ?? ""} /></label>
          </ActieFormulier>
          <p className="uitleg">Publiceren maakt deze versie definitief. De concepten van alle bedrijven volgen dan meteen; geopende audits niet.</p>
          <ActieFormulier actie={publiceerChecklijstActie} knop={`Versie ${v.versie} publiceren`}>
            <input type="hidden" name="versieId" value={v.id} />
          </ActieFormulier>
          <details className="verwijderen">
            <summary>Conceptversie verwijderen</summary>
            <ActieFormulier actie={verwijderChecklijstConceptActie} knop="Verwijderen" gevaar>
              <input type="hidden" name="versieId" value={v.id} />
            </ActieFormulier>
          </details>
        </section>
      )}

      {boeken.map((boek) => (
        <details key={boek} className="audit-boek" open={concept}>
          <summary>{boekNaam(boek)} <span className="uitleg">· {v.eisen.filter((e) => e.boek === boek).length} eisen</span></summary>
          {v.eisen.filter((e) => e.boek === boek).map((e) => (
            <article key={e.id} className="audit-eis">
              <div className="eis-kop"><code>{e.code}</code><strong>{e.verwijzing ? `${e.verwijzing} · ` : ""}{e.categorie}</strong></div>
              <p className="eis-tekst">{e.eis}</p>
              {e.actieTitel && <p className="uitleg">Actievoorstel: {e.actieTitel}</p>}
              {concept && (
                <details className="geen-print">
                  <summary>Wijzigen</summary>
                  <ActieFormulier actie={wijzigChecklijstEisActie} knop="Bewaren" behoudInvoer>
                    <input type="hidden" name="eisId" value={e.id} />
                    <EisVelden e={e} />
                  </ActieFormulier>
                  <ActieFormulier actie={verwijderChecklijstEisActie} knop="Uit deze versie verwijderen" className="formulier-rij" gevaar>
                    <input type="hidden" name="eisId" value={e.id} />
                  </ActieFormulier>
                </details>
              )}
            </article>
          ))}
        </details>
      ))}

      {concept && (
        <section className="vak vak-invoer geen-print">
          <h2>Eis toevoegen</h2>
          <p className="uitleg">Een nieuwe code geeft een nieuwe eis in elke audit. Hergebruik geen code van een eis die je verwijderde: dan neemt de nieuwe eis het vorige resultaat over.</p>
          <ActieFormulier actie={nieuweChecklijstEisActie} knop="Toevoegen">
            <input type="hidden" name="versieId" value={v.id} />
            <label>Code <span className="verplicht">(verplicht)</span><input name="code" required maxLength={40} placeholder="C-I-38" /></label>
            <EisVelden />
          </ActieFormulier>
        </section>
      )}
    </>
  );
}
