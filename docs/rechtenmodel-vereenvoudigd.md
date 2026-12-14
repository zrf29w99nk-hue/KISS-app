# KIS – Vereenvoudigd rechtenmodel

Versie 1.0, 14 december 2026. Status: **gebouwd** (PR na stap 6), volgens de beslissingen van Rob van 14/12/2026. Vervangt de vier vaste rollen uit stap 1 tot 6.

## 1. Beslist door Rob (14/12/2026)

1. Iedereen is gewoon **gebruiker** tot hij of zij als **admin** aangeduid wordt. Ook een externe consultant is gewoon admin of gebruiker.
2. De **functie** staat één keer bij de persoon in het bedrijfsprofiel en vormt de basis voor het organigram, samen met **rapporteert rechtstreeks aan**.
3. Per gebruiker per module drie niveaus: **niet zichtbaar, bekijken, bewerken**.
4. **Snelle invoer** in het logboek kan altijd, voor iedereen.
5. **Geen** apart vinkje "vertrouwelijk" voor gewone gebruikers: vertrouwelijke gegevens van anderen ziet enkel de admin.
6. **Standaardinstellingen** voor een nieuwe gebruiker en **rechten overnemen** van een collega.
7. **Instellingen van een module** (categorieën, documentsoorten, archieftermijn): enkel admin.

## 2. Wat iemand mag

| | Admin | Gebruiker |
|---|---|---|
| Snelle invoer logboek, eigen items zien en aanvullen zolang Nieuw | ja | ja, altijd |
| Modules zien en bewerken | alle | per module ingesteld (standaard: bekijken) |
| Vertrouwelijke logboekitems en documenten van anderen | ja | nee (eigen vertrouwelijke items wel) |
| Document vertrouwelijk maken | ja | nee |
| Instellingen van modules, bedrijfsinstellingen, gebruikers, activiteitenlog, alle bestanden | ja | nee |

Wat de niveaus betekenen:

| Module | Bekijken | Bewerken (omvat bekijken) |
|---|---|---|
| Logboek | Lijst en items van anderen bekijken (zonder niveau: enkel de eigen items). | Alle items aanvullen, verwerken, koppelen, archiveren, verwijderen; jaarcijfers. |
| Bedrijfsprofiel | Profiel bekijken. | Identiteit, NACE, vestigingen, afdelingen, personen, rollen wijzigen. |
| Bibliotheek | Geldende versies bekijken. | Documenten en versies beheren, concepten en oudere versies zien. |

"Niet zichtbaar" geldt ook voor een rechtstreekse link en voor de link naar een bestand. De module verdwijnt uit het menu. Modules die nog gebouwd worden (agenda, meldingen …) krijgen nu al een niveau; het niveau geldt zodra ze in het abonnement zitten.

Zonder eigen instelling geldt het standaardniveau **Bekijken**. Een admin heeft altijd alles, los van eventuele eigen instellingen. Er blijft altijd minstens één admin per bedrijf.

**Interpretatie (TE BEVESTIGEN):** de auteur van een logboekitem kan het eigen item nog altijd als vertrouwelijk markeren (zoals voordien). Antwoord 5 lazen we als: een gewone gebruiker krijgt geen recht om vertrouwelijke items van anderen te zien.

## 3. Omzetting van bestaande toegangen (migratie 0017)

| Vroeger | Nu |
|---|---|
| Bedrijfsadmin, consultant | Admin |
| Preventiemedewerker | Gebruiker: logboek en bibliotheek **bewerken**, de rest **bekijken**. Ziet geen vertrouwelijke items van anderen meer en heeft geen archieftermijn of alle bestanden meer. |
| Gebruiker | Gebruiker: alles **bekijken** (standaard) |

Het activiteitenlog toont de oude rollen als "… (oud)".

## 4. Schermen

- **Bedrijfsinstellingen → Gebruikers en toegang**: rol (admin/gebruiker), per gebruiker een uitklapper met een keuzelijst per module, "Rechten overnemen van" een andere gebruiker, en de functie. Heeft een gebruiker nog geen persoon in het profiel, dan maakt "Functie invullen" die persoon aan (gekoppeld aan het account) en opent ze.
- **Bedrijfsprofiel → Personen**: nieuw veld "Rapporteert rechtstreeks aan", kolom in de lijst, en op de pagina van een persoon wie aan hem of haar rapporteert.
- **KIS-beheer → Nieuw bedrijf**: de eerste gebruiker is altijd admin.

## 5. Databank

- `toegang.rol` enkel `admin` of `gebruiker` (CHECK).
- Nieuwe tabel `toegang_module` (bedrijf, gebruiker, module, niveau, gewijzigd door/op). Geen verwijderen: "niet zichtbaar" is een niveau. Rijbeveiliging per bedrijf, elke wijziging in het activiteitenlog ("Module Logboek voor Jan: Bewerken").
- `persoon.rapporteert_aan_id` (zelfde bedrijf, FK). Een trigger weigert een kring (ook onrechtstreeks), een niet-actieve leidinggevende, en een persoon "niet meer actief" zetten zolang iemand nog rechtstreeks aan hem of haar rapporteert.

## 6. Code

- `src/kern/rechten.ts`: rollen, niveaus, `berekenRechten(rol, niveaus)` (pure functie), `heeftRecht(ctx, recht)`.
- `src/kern/toegang.ts`: context met niveaus, `zichtbareModules`, `zetModuleNiveaus`, `neemRechtenOver`, `persoonVoorGebruiker`.
- Nieuwe rechten: `logboek.lezen`, `bedrijfsprofiel.wijzigen`, `vertrouwelijk.lezen` (vervangt `logboek.vertrouwelijk_lezen`).

## 7. Tests

`tests/rechten.test.ts` (berekening) en `tests/rechtenmodel.test.ts` (databank): standaardniveau, niet zichtbaar ook via link en bestandslink, snelle invoer blijft, enkel modules uit het abonnement, rechten overnemen, vertrouwelijk enkel admin, laatste admin, persoon vanuit gebruiker, rapporteert aan zonder kring. Alle tests van stap 1 tot 6 zijn omgezet (116 tests).

## 8. Later

- Organigram tonen (stap profiel deel II) op basis van "rapporteert aan".
- Ongevalsdetails (stap 10) vallen onder "vertrouwelijk" en dus enkel admin, tenzij Rob anders beslist.
