import { ActieFormulier } from "@/components/ActieFormulier";
import { GeenToegangMelding } from "@/components/GeenToegang";
import Link from "next/link";
import { bewaarModuleNiveaus, bewaarRol, intrekken, persoonVanGebruiker, rechtenOvernemen, voegToegangToe } from "@/app/acties";
import { actiefBedrijf } from "@/kern/sessie";
import { actieveModules, instelbareModules, lijstToegang, moduleNiveausVanBedrijf } from "@/kern/toegang";
import { heeftRecht, isRol, NIVEAU_NAMEN, NIVEAUS, niveauVoor, ROL_NAMEN, ROL_UITLEG, ROLLEN } from "@/kern/rechten";
import { MODULES } from "@/modules/registry";

function RolKeuze({ waarde }: { waarde?: string }) {
  return (
    <select name="rol" defaultValue={waarde ?? "gebruiker"} aria-label="Rol">
      {ROLLEN.map((r) => <option key={r} value={r}>{ROL_NAMEN[r]}</option>)}
    </select>
  );
}

const datum = (d: Date) => d.toLocaleDateString("nl-BE", { day: "2-digit", month: "2-digit", year: "numeric" });

export default async function Instellingen() {
  const ctx = await actiefBedrijf();
  // Rechtencontrole op de server: ook een rechtstreekse link geeft geen toegang.
  if (!heeftRecht(ctx, "bedrijf.instellingen")) {
    return <GeenToegangMelding tekst="Enkel een admin kan de bedrijfsinstellingen openen." />;
  }
  const [toegangen, modules, instelbaar, niveaus] = await Promise.all([
    lijstToegang(ctx), actieveModules(ctx), instelbareModules(ctx), moduleNiveausVanBedrijf(ctx),
  ]);
  const gebruikers = toegangen.filter((t) => t.rol === "gebruiker");
  const b = ctx.bedrijf.id;

  return (
    <>
      <h1>Bedrijfsinstellingen</h1>
      <p className="uitleg">Voor {ctx.bedrijf.naam}.</p>

      <h2>Bedrijfsgegevens</h2>
      <p>
        Naam, ondernemingsnummer, NACE-codes, vestigingen, afdelingen, personen en rollen beheer je in het{" "}
        <Link href="/bedrijfsprofiel">bedrijfsprofiel</Link>. De categorieën van het logboek staan bij de{" "}
        <Link href="/logboek/instellingen">instellingen van het logboek</Link>.
      </p>

      <h2>Gebruikers en toegang</h2>
      <p className="uitleg">
        Een admin heeft alle rechten. Een gebruiker kan altijd snel een logboekitem invoeren en ziet of bewerkt verder enkel
        de modules die je hieronder per gebruiker instelt. De functie vul je één keer in bij de persoon in het bedrijfsprofiel.
      </p>
      <table className="tabel">
        <thead><tr><th>Naam en functie</th><th>E-mail</th><th>Rol</th><th>Modules</th><th>Sinds</th><th></th></tr></thead>
        <tbody>
          {toegangen.map((t) => {
            const eigen = niveaus.get(t.gebruikerId) ?? {};
            const rol = isRol(t.rol) ? t.rol : "gebruiker";
            const anderen = gebruikers.filter((g) => g.gebruikerId !== t.gebruikerId);
            return (
              <tr key={t.id}>
                <td>
                  {t.naam}{t.gebruikerId === ctx.gebruiker.id && " (jij)"}
                  <br />
                  {t.persoonId
                    ? <Link href={`/bedrijfsprofiel/personen/${t.persoonId}`} className="uitleg">{t.functie || "Functie invullen"}</Link>
                    : (
                      <ActieFormulier actie={persoonVanGebruiker} knop="Functie invullen" className="formulier-rij">
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="gebruikerId" value={t.gebruikerId} />
                      </ActieFormulier>
                    )}
                </td>
                <td>{t.email}</td>
                <td>
                  <ActieFormulier actie={bewaarRol} knop="Wijzig" className="formulier-rij">
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="toegangId" value={t.id} />
                    <RolKeuze waarde={t.rol} />
                  </ActieFormulier>
                </td>
                <td>
                  {rol === "admin" ? <span className="uitleg">Alle modules (admin)</span> : (
                    <details>
                      <summary>{instelbaar.map((m) => `${m.naam}: ${NIVEAU_NAMEN[niveauVoor(rol, eigen, m.slug)]}`).filter((_, i) => i < 3).join(" · ")}{instelbaar.length > 3 && " …"}</summary>
                      <ActieFormulier actie={bewaarModuleNiveaus} knop="Modules bewaren" behoudInvoer>
                        <input type="hidden" name="bedrijfId" value={b} />
                        <input type="hidden" name="gebruikerId" value={t.gebruikerId} />
                        {instelbaar.map((m) => (
                          <label key={m.slug}>{m.naam}{m.status !== "beschikbaar" && <span className="uitleg"> (in opbouw)</span>}
                            <select name={`niveau_${m.slug}`} defaultValue={niveauVoor(rol, eigen, m.slug)}>
                              {NIVEAUS.map((n) => <option key={n} value={n}>{NIVEAU_NAMEN[n]}</option>)}
                            </select>
                          </label>
                        ))}
                      </ActieFormulier>
                      {anderen.length > 0 && (
                        <ActieFormulier actie={rechtenOvernemen} knop="Overnemen" className="formulier-rij">
                          <input type="hidden" name="bedrijfId" value={b} />
                          <input type="hidden" name="gebruikerId" value={t.gebruikerId} />
                          <label>Rechten overnemen van
                            <select name="vanGebruikerId">
                              {anderen.map((g) => <option key={g.gebruikerId} value={g.gebruikerId}>{g.naam}</option>)}
                            </select>
                          </label>
                        </ActieFormulier>
                      )}
                    </details>
                  )}
                </td>
                <td>{datum(t.toegekendOp)}</td>
                <td>
                  <ActieFormulier actie={intrekken} knop="Toegang intrekken" className="formulier-rij" gevaar>
                    <input type="hidden" name="bedrijfId" value={b} />
                    <input type="hidden" name="toegangId" value={t.id} />
                  </ActieFormulier>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h3>Iemand toegang geven</h3>
      <p className="uitleg">
        Bestaat er al een account met dit e-mailadres (bijvoorbeeld een consultant), dan krijgt dat account toegang.
        Anders maakt KIS een nieuw account met een tijdelijk wachtwoord. Een nieuwe gebruiker krijgt standaard
        „Bekijken” voor alle modules; pas dat daarna aan of neem de rechten van een collega over.
      </p>
      <ActieFormulier actie={voegToegangToe} knop="Toegang geven">
        <input type="hidden" name="bedrijfId" value={b} />
        <label>E-mailadres<input name="email" type="email" required /></label>
        <label>Naam (enkel nodig voor een nieuw account)<input name="naam" maxLength={200} /></label>
        <label>Rol<RolKeuze /></label>
      </ActieFormulier>
      <ul className="uitleg">
        {ROLLEN.map((r) => <li key={r}><strong>{ROL_NAMEN[r]}</strong>: {ROL_UITLEG[r]}</li>)}
      </ul>

      <h2>Modules in het abonnement</h2>
      <p className="uitleg">Het abonnement wordt ingesteld door KIS. Wat een gebruiker binnen een module mag, stel je hierboven per gebruiker in.</p>
      <table className="tabel">
        <thead><tr><th>Module</th><th>Fase</th><th>Beschikbaar</th></tr></thead>
        <tbody>
          {MODULES.filter((m) => m.fase === 1).map((m) => (
            <tr key={m.slug}><td>{m.naam}</td><td>{m.fase}</td><td>{m.basis ? "Ja (basis)" : modules.has(m.slug) ? "Ja" : "Nee"}</td></tr>
          ))}
        </tbody>
      </table>
      {toegangen.some((t) => !isRol(t.rol)) && <p className="fout">Onbekende rol gevonden; contacteer KIS.</p>}
    </>
  );
}
