"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActieStaat } from "@/app/acties";
import type { Categorie } from "@/kern/logboek-regels";
import { MAX_BIJLAGEN, MAX_BIJLAGEN_SAMEN, MAX_TEKST, MAX_TITEL } from "@/kern/logboek-regels";

type Actie = (staat: ActieStaat | null, fd: FormData) => Promise<ActieStaat>;

export interface Bestandsregels { maxGrootte: number; extensies: string[] }

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Controle vooraf in de browser, zodat een te groot bestand niet eerst volledig verstuurd wordt. De server controleert opnieuw. */
function controleerBestanden(input: HTMLInputElement | null, regels: Bestandsregels): string | null {
  const files = Array.from(input?.files ?? []);
  if (files.length > MAX_BIJLAGEN) return `Maximaal ${MAX_BIJLAGEN} bijlagen per keer.`;
  const teGroot = files.find((f) => f.size > regels.maxGrootte);
  if (teGroot) return `Het bestand "${teGroot.name}" is te groot (maximaal ${mb(regels.maxGrootte)}).`;
  if (files.reduce((s, f) => s + f.size, 0) > MAX_BIJLAGEN_SAMEN) return `De bijlagen zijn samen te groot (maximaal ${mb(MAX_BIJLAGEN_SAMEN)} per keer).`;
  return null;
}

function Bijlagenveld({ regels, inputRef, label = "Bestanden of foto's (optioneel)" }: {
  regels: Bestandsregels; inputRef: React.RefObject<HTMLInputElement | null>; label?: string;
}) {
  return (
    <label>{label}
      <input ref={inputRef} type="file" name="bijlagen" multiple accept={regels.extensies.map((e) => `.${e}`).join(",")} />
      <span className="uitleg">Maximaal {MAX_BIJLAGEN} bestanden, elk tot {mb(regels.maxGrootte)}. Pdf, foto&apos;s en Office-bestanden.</span>
    </label>
  );
}

/** Enkel actieve categorieën, plus de huidige categorie van het item als die intussen uitgeschakeld werd. */
function Categoriekeuze({ waarde, categorieen }: { waarde?: string | null; categorieen: readonly Categorie[] }) {
  const keuzes = categorieen.filter((c) => c.actief || c.code === waarde);
  return (
    <label>Categorie (optioneel)
      <select name="categorie" defaultValue={waarde ?? ""}>
        <option value="">Geen categorie</option>
        {keuzes.map((c) => <option key={c.code} value={c.code}>{c.naam}{c.actief ? "" : " (uitgeschakeld)"}</option>)}
      </select>
    </label>
  );
}

function Vertrouwelijkvak({ waarde }: { waarde?: boolean }) {
  return (
    <label className="vinkje">
      <input type="checkbox" name="vertrouwelijk" value="ja" defaultChecked={!!waarde} />
      <span>Vertrouwelijk <span className="uitleg">(bv. persoonsgegevens of details van een ongeval): enkel jij en de preventieverantwoordelijken zien dit item</span></span>
    </label>
  );
}

function Resultaat({ staat, lokaal }: { staat: ActieStaat | null; lokaal: string | null }) {
  const fout = lokaal ?? staat?.fout;
  return (
    <>
      {fout && <p className="fout" role="alert">{fout}</p>}
      {!lokaal && staat?.ok && (
        <p className="ok" role="status">
          {staat.ok}{" "}
          {staat.nieuwItem && <Link href={`/logboek/${staat.nieuwItem.id}`}>Openen</Link>}
        </p>
      )}
    </>
  );
}

/**
 * Snelle invoer op het beginscherm. Enkel de titel is verplicht.
 * Na bewaren wordt het formulier leeggemaakt, klaar voor het volgende item.
 */
export function SnelleInvoer({ actie, bedrijfId, regels, categorieen }: {
  actie: Actie; bedrijfId: string; regels: Bestandsregels; categorieen: readonly Categorie[];
}) {
  const [staat, verstuur, bezig] = useActionState(actie, null);
  const [lokaal, setLokaal] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const bestanden = useRef<HTMLInputElement>(null);
  const titel = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (staat?.nieuwItem) {
      form.current?.reset();
      titel.current?.focus();
    }
  }, [staat]);

  return (
    <form ref={form} action={verstuur} className="formulier snelle-invoer"
      onSubmit={(e) => {
        const f = controleerBestanden(bestanden.current, regels);
        setLokaal(f);
        if (f) e.preventDefault();
      }}>
      <input type="hidden" name="bedrijfId" value={bedrijfId} />
      <label>Titel <span className="verplicht">(verplicht)</span>
        <input ref={titel} name="titel" required maxLength={MAX_TITEL} autoComplete="off"
          placeholder="Bv. Losliggende kabel in gang 3" />
      </label>
      <Vertrouwelijkvak />
      <details>
        <summary>Meer toevoegen: tekst, categorie, bestanden</summary>
        <div className="formulier">
          <label>Tekst (optioneel)
            <textarea name="tekst" rows={4} maxLength={MAX_TEKST} />
          </label>
          <Categoriekeuze categorieen={categorieen} />
          <Bijlagenveld regels={regels} inputRef={bestanden} />
        </div>
      </details>
      <button type="submit" disabled={bezig} className="knop">{bezig ? "Even geduld…" : "Bewaren in logboek"}</button>
      <Resultaat staat={staat} lokaal={lokaal} />
    </form>
  );
}

/** Titel, tekst en categorie van een bestaand item aanvullen. */
export function LogboekBewerken({ actie, bedrijfId, item, categorieen }: {
  actie: Actie; bedrijfId: string; categorieen: readonly Categorie[]; item: { id: string; titel: string; tekst: string | null; categorie: string | null; vertrouwelijk: boolean };
}) {
  const [staat, verstuur, bezig] = useActionState(actie, null);
  return (
    <form action={verstuur} className="formulier">
      <input type="hidden" name="bedrijfId" value={bedrijfId} />
      <input type="hidden" name="itemId" value={item.id} />
      <label>Titel <span className="verplicht">(verplicht)</span>
        <input name="titel" required maxLength={MAX_TITEL} defaultValue={item.titel} />
      </label>
      <label>Tekst (optioneel)
        <textarea name="tekst" rows={6} maxLength={MAX_TEKST} defaultValue={item.tekst ?? ""} />
      </label>
      <Categoriekeuze waarde={item.categorie} categorieen={categorieen} />
      <Vertrouwelijkvak waarde={item.vertrouwelijk} />
      <button type="submit" disabled={bezig} className="knop">{bezig ? "Even geduld…" : "Wijzigingen bewaren"}</button>
      <Resultaat staat={staat} lokaal={null} />
    </form>
  );
}

/** Bijlagen toevoegen aan een bestaand item. */
export function BijlagenToevoegen({ actie, bedrijfId, itemId, regels }: {
  actie: Actie; bedrijfId: string; itemId: string; regels: Bestandsregels;
}) {
  const [staat, verstuur, bezig] = useActionState(actie, null);
  const [lokaal, setLokaal] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const bestanden = useRef<HTMLInputElement>(null);
  useEffect(() => { if (staat?.ok) form.current?.reset(); }, [staat]);
  return (
    <form ref={form} action={verstuur} className="formulier"
      onSubmit={(e) => {
        const f = controleerBestanden(bestanden.current, regels);
        setLokaal(f);
        if (f) e.preventDefault();
      }}>
      <input type="hidden" name="bedrijfId" value={bedrijfId} />
      <input type="hidden" name="itemId" value={itemId} />
      <Bijlagenveld regels={regels} inputRef={bestanden} label="Bestanden of foto's toevoegen" />
      <button type="submit" disabled={bezig} className="knop">{bezig ? "Even geduld…" : "Toevoegen"}</button>
      <Resultaat staat={staat} lokaal={lokaal} />
    </form>
  );
}
