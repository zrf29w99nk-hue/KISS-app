/** Invoervelden van een persoon (toevoegen en wijzigen). */
export function PersoonVelden({ persoon, accounts, leidinggevenden }: {
  persoon?: { voornaam: string; achternaam: string; functie: string | null; email: string | null; telefoon: string | null; gebruikerId: string | null; rapporteertAanId: string | null };
  accounts: { id: string; naam: string; email: string }[];
  /** Actieve personen die als rechtstreekse leidinggevende gekozen kunnen worden. */
  leidinggevenden: { id: string; voornaam: string; achternaam: string; functie: string | null }[];
}) {
  return (
    <>
      <label>Voornaam <span className="verplicht">(verplicht)</span><input name="voornaam" required maxLength={100} defaultValue={persoon?.voornaam} /></label>
      <label>Achternaam <span className="verplicht">(verplicht)</span><input name="achternaam" required maxLength={100} defaultValue={persoon?.achternaam} /></label>
      <label>Functie (optioneel)<input name="functie" maxLength={200} defaultValue={persoon?.functie ?? ""} placeholder="Bv. werkleider" />
        <span className="uitleg">Enkel ter info. Rollen en verantwoordelijkheden worden nooit uit de functietitel afgeleid.</span>
      </label>
      <label>Rapporteert rechtstreeks aan (optioneel)
        <select name="rapporteertAanId" defaultValue={persoon?.rapporteertAanId ?? ""}>
          <option value="">Niemand (bv. zaakvoerder)</option>
          {leidinggevenden.map((l) => <option key={l.id} value={l.id}>{l.voornaam} {l.achternaam}{l.functie ? ` (${l.functie})` : ""}</option>)}
        </select>
        <span className="uitleg">Basis voor het organigram.</span>
      </label>
      <label>E-mail (werk, optioneel)<input name="email" type="email" maxLength={254} defaultValue={persoon?.email ?? ""} /></label>
      <label>Telefoon (werk, optioneel)<input name="telefoon" maxLength={50} defaultValue={persoon?.telefoon ?? ""} /></label>
      <label>Gekoppeld KIS-account (optioneel)
        <select name="gebruikerId" defaultValue={persoon?.gebruikerId ?? ""}>
          <option value="">Geen account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.naam} ({a.email})</option>)}
        </select>
        <span className="uitleg">Zo zijn de persoon in het profiel en de gebruiker in KIS dezelfde (bv. later als auteur en verantwoordelijke).</span>
      </label>
    </>
  );
}
