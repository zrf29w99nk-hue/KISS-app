# Stap 5: bedrijfsprofiel deel I en logboekcategorieën

Versie 0.1, 8 december 2026. Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt, **[TE VALIDEREN]** inhoudelijk of juridisch na te kijken.

Afbakening volgens het fundamentdocument (§3, stap 5): identiteit, NACE-codes, vestigingen, afdelingen, personen en roltoewijzingen. Klaar wanneer: één persoon met drie rollen één keer ingevoerd wordt en correct op drie plaatsen verschijnt. Dat is getest (databanktest en in de browser).

Op vraag van Rob komt in deze stap ook het **categoriebeheer van het logboek per bedrijf** mee. **[VASTGELEGD, 8/12/2026]**

Niet in deze stap (deel II, stap 7): interne en externe preventieorganisatie als eigen scherm, externe dienst (EDPBW) met contactpersonen, noodorganisatie als eigen scherm, organigram met rapporteringslijnen, logo, beleidsverklaring met versies, basisdocumenten.

## Wat werkt

### Bedrijfsprofiel (menu: Bedrijfsprofiel)

- **Overzicht** met bedrijfsgegevens, NACE-codes, vestigingen en afdelingen, en "Wie doet wat" (lopende rollen per groep).
- **Bedrijfsgegevens:** naam, vennootschapsvorm (lijst of vrij), ondernemingsnummer, adres, telefoon, algemeen e-mailadres, website, korte omschrijving van de activiteiten. Alles optioneel behalve de naam. De bedrijfsnaam wijzig je nu hier (niet meer bij Bedrijfsinstellingen).
- **Ondernemingsnummer:** KIS aanvaardt "BE 0123.456.749", "0123456749" en het oude 9-cijferige formaat, en controleert de vorm en het controlegetal (modulo 97). KIS controleert niet of het nummer in de KBO bestaat. **[VOORSTEL]** één veld "ondernemingsnummer (= btw-nummer zonder BE)" in plaats van twee aparte velden.
- **NACE-codes:** meerdere codes, één hoofdactiviteit. Een code verwijderen kan niet; beëindigen wel (blijft in de historiek). KIS controleert enkel de vorm (2 tot 5 cijfers, opgeslagen als 43.210). **[TE VALIDEREN]** De officiële lijst NACE-BEL 2025 zit niet in KIS; eventueel later inladen zodat de omschrijving automatisch komt.
- **Vestigingen en afdelingen:** een expliciete boom. Een vestiging staat rechtstreeks onder het bedrijf; een afdeling onder een vestiging, een andere afdeling of rechtstreeks onder het bedrijf. Adres en opmerking optioneel. Opheffen in plaats van verwijderen; heropenen kan.
- **Personen:** voornaam, achternaam (verplicht), functie, werk-e-mail, werktelefoon, optioneel gekoppeld KIS-account. Eén keer ingevoerd. "Niet meer actief" (bv. uit dienst) in plaats van verwijderen.
- **Rollen:** op de pagina van een persoon: rol kiezen, optioneel voor welke vestiging of afdeling, begindatum. Beëindigen = einddatum invullen. Vroegere rollen blijven zichtbaar bij de persoon.

### Logboekcategorieën (Logboek, Instellingen logboek)

- Elk bedrijf start met de standaardlijst: Vaststelling, Suggestie, Incident of ongeval, Melding, Vraag, Agendapunt, Andere. Bestaande bedrijven kregen die lijst bij de migratie; nieuwe bedrijven krijgen ze automatisch.
- Toevoegen, hernoemen, volgorde wijzigen (↑ ↓), uitschakelen en opnieuw inschakelen. Maximaal 30 actieve categorieën. **[VOORSTEL]**
- Verwijderen kan niet. Een uitgeschakelde categorie is niet meer te kiezen bij nieuwe invoer, maar bestaande items behouden ze en blijven erop filterbaar.
- Hernoemen verandert enkel de weergave, ook bij oudere items. Het item bewaart een vaste code; het technisch activiteitenlog bewaart de oude naam. **[VOORSTEL]**
- Wie: preventiemedewerker, bedrijfsadmin en consultant (recht "logboek.instellingen"), in lijn met Robs beslissing over de logboekinstellingen. **[VOORSTEL]** (zie vraag 1)

## Rechten

| Handeling | Gebruiker | Preventiemedewerker | Bedrijfsadmin / consultant |
|---|---|---|---|
| Bedrijfsprofiel bekijken (ook personen, rollen en hun werkcontactgegevens) | ja | ja | ja |
| Bedrijfsprofiel wijzigen | nee | nee | ja |
| Logboekcategorieën beheren | nee | ja | ja |

**[VASTGELEGD]** enkel bedrijfsadmin of gemachtigde consultant wijzigt het profiel. **[VOORSTEL]** iedereen met toegang mag het profiel bekijken (zie vraag 2). De controle gebeurt op de server en in de databank, niet enkel door knoppen te verbergen.

## Hoe "één keer invoeren" werkt

- Persoon en rol zijn aparte gegevens. Een roltoewijzing verwijst naar de persoon; ze kopieert geen naam. Wijzig je de naam van een persoon, dan tonen alle overzichten meteen de nieuwe naam (getest).
- "Wie doet wat", de pagina's van vestigingen en afdelingen en de pagina van de persoon tonen dezelfde toewijzingen. In stap 7 tonen de schermen voor preventieorganisatie en noodorganisatie ook dezelfde toewijzingen, zonder nieuwe invoer.
- Een gekoppeld KIS-account maakt dat "de gebruiker" en "de persoon" dezelfde zijn (later nuttig voor auteur en verantwoordelijke). Enkel een account met toegang tot het bedrijf, en maximaal één actieve persoon per account.
- **Actueel versus historisch:** het profiel is altijd actueel. Het technisch activiteitenlog bewaart elke wijziging (oud en nieuw). Wanneer vanaf stap 6 een document of rapport wordt afgesloten, legt dat document zelf een momentopname vast van de bedrijfsgegevens die het gebruikt. Een latere wijziging aan het profiel herschrijft dus geen afgesloten document. **[VASTGELEGD principe, VOORSTEL techniek]**

## Rollenlijst **[VOORSTEL, TE VALIDEREN]**

| Groep | Rollen |
|---|---|
| Leiding en management | Zaakvoerder, Bestuurder, Lid van directie of management, Leidinggevende (hiërarchische lijn) |
| Interne preventieorganisatie | Interne preventieadviseur, Vertrouwenspersoon, Lid comité PBW |
| Noodorganisatie en eerste hulp | Hulpverlener (eerste hulp), Lid eerste interventieploeg (brand, evacuatie) |
| Andere | Contactpersoon, Andere rol (met eigen omschrijving) |

Dit is een hulplijst, geen opsomming van wettelijke verplichtingen. KIS controleert niet welke rollen verplicht zijn, onder welke voorwaarden of met welke opleiding, en beweert nergens dat een bedrijf "in orde" is omdat een rol ingevuld is. Rollen bij de externe dienst (preventieadviseur, arbeidsarts) volgen in deel II bij de externe organisaties.

## Regels die de databank zelf bewaakt

- Rijbeveiliging per bedrijf op alle nieuwe tabellen; de app kan niets verwijderen. Verwijzingen tussen bedrijven zijn technisch onmogelijk (bv. een afdeling van bedrijf A onder een vestiging van bedrijf B).
- Een afdeling kan niet onder zichzelf of onder een eigen onderafdeling hangen. Een vestiging hangt nooit onder een andere eenheid.
- Geen twee actieve eenheden met dezelfde naam op dezelfde plaats.
- Opheffen van een eenheid: niet zolang er actieve afdelingen of lopende rollen aan hangen.
- Een persoon "niet meer actief" zetten: niet zolang er lopende rollen zijn. Niets verandert ongemerkt; KIS beëindigt geen rollen op eigen houtje.
- Persoon en rol van een toewijzing kunnen niet wijzigen (beëindigen en nieuw toekennen). Einddatum niet vóór de begindatum. Geen twee lopende identieke toewijzingen.
- Een logboekitem verwijst altijd naar een bestaande categorie van hetzelfde bedrijf; een nieuwe of gewijzigde categorie moet actief zijn. De code van een categorie kan niet wijzigen.
- Alle nieuwe tabellen staan in het technisch activiteitenlog.

## Gegevensbescherming

- Enkel werkgegevens van personen: geen rijksregisternummer, geboortedatum of privéadres. Dat staat ook op het scherm.
- Contactgegevens zijn zichtbaar voor iedereen met toegang tot het bedrijf (zie vraag 2).

## Hoe je het kan proberen

1. Meld aan als bedrijfsadmin, kies het bedrijf, klik links op **Bedrijfsprofiel**.
2. Open "Bedrijfsgegevens wijzigen", vul een ondernemingsnummer in (bv. 0123.456.749 is een geldig testnummer; 0123.456.748 wordt geweigerd).
3. Voeg een NACE-code toe, en daarna een tweede als hoofdactiviteit.
4. Tab **Vestigingen en afdelingen**: voeg een vestiging toe en daaronder een afdeling. Probeer de vestiging op te heffen (wordt geweigerd zolang de afdeling actief is).
5. Tab **Personen en rollen**: voeg een persoon toe, ken op de pagina van de persoon drie rollen toe (bv. zaakvoerder, interne preventieadviseur, hulpverlener voor de afdeling). Bekijk het **Overzicht**: de persoon staat drie keer in "Wie doet wat" en één keer in de personenlijst.
6. Logboek, **Instellingen logboek**: voeg een categorie toe, schakel er een uit en kijk naar de keuzelijst bij de snelle invoer.
7. Meld aan als gewone gebruiker: het profiel is zichtbaar, zonder wijzigknoppen; Instellingen logboek geeft "Geen toegang".

## Getest

- 18 nieuwe tests (profielregels en databank): ondernemingsnummer en NACE-vorm, boom en kringen, opheffen, drie rollen op drie plaatsen, naamwijziging overal zichtbaar, historiek van rollen, niet-actief met lopende rollen, accountkoppeling, strikte scheiding tussen bedrijven, activiteitenlog, categorieën (standaardlijst, rechten, scheiding, uitschakelen met behoud in bestaande items, geen verwijdering, hernoemen en volgorde).
- Volledige testreeks: 93 tests groen. Typecontrole, lint en build in orde.
- Migratie getest op een databank met bestaande items en categorieën.
- Doorgeklikt in de browser (Playwright) als bedrijfsadmin en als gewone gebruiker.

## Vragen voor Rob

1. **Categoriebeheer:** nu bij de logboekinstellingen, voor preventiemedewerker, bedrijfsadmin en consultant (zoals de archieftermijn). Moet het enkel voor de bedrijfsadmin en consultant zijn, of wil je daarnaast een link in het bedrijfsprofiel?
2. **Wie ziet het profiel?** Voorstel: iedereen met toegang ziet het profiel, ook namen, rollen en werkcontactgegevens van personen (handig om te weten wie hulpverlener is). Of moeten gewone gebruikers de contactgegevens niet zien?
3. **Rollenlijst:** klopt de lijst hierboven als startpunt? Ontbreekt er iets voor kleine bedrijven (bv. "aangestelde voor ...")? Ik voeg niets toe zonder jouw inhoudelijke bevestiging.
4. **Werven:** moet "werf" al een derde soort eenheid zijn (naast vestiging en afdeling), of wachten we tot de werkplekinspecties (stap 11) met werfnummers?
5. **Ondernemingsnummer:** volstaat één veld, of wil je een apart btw-nummer (bv. voor bedrijven die niet btw-plichtig zijn, of buitenlandse bedrijven)?
