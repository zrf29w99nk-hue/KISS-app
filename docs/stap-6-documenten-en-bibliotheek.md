# Stap 6: documenten en basis van de bibliotheek

Versie 0.2, 14 december 2026 (antwoorden van Rob verwerkt). Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt, **[TE VALIDEREN]** inhoudelijk of juridisch na te kijken.

Afbakening volgens het fundamentdocument (§3, stap 6): documentmodel met versies en status, bibliotheekoverzicht, upload van eigen documenten, blanco sjablonen. Klaar wanneer: een document dat op twee plaatsen zichtbaar is, aantoonbaar hetzelfde document is, en oudere versies raadpleegbaar blijven. Beide zijn getest (databanktest en in de browser).

Niet in deze stap: procedures opstellen via instelbare sjablonen (stap 12), beleidsverklaring en logo (stap 7), documenten van latere hoofdstukken (audit, meldingen, inspecties), centrale KIS-sjablonen voor alle klanten (beslist: stap 12), goedkeuringsflow met meerdere personen, PDF-export.

## Wat werkt

### Bibliotheek (menu: Bibliotheek)

- **Overzicht** van alle documenten die je mag zien: nummer, titel, soort, status, geldende versie en "te herzien tegen". Zoeken op woord of nummer (DOC-2026-0001 of 2026-1), filteren op soort, hoofdstuk en (voor beheerders) status.
- **Twee tabbladen:** Documenten en Blanco sjablonen. Een sjabloon is een document van de soort "Sjabloon (blanco)" (bv. een leeg inspectieformulier in Word). Je downloadt het, vult het in en laadt het ingevulde exemplaar op als nieuw document.
- **Nieuw document opladen** (beheerders): titel (verplicht), soort, "ook tonen in", omschrijving, te herzien tegen, vertrouwelijk, en één bestand (verplicht). Keuze: concept of meteen definitief.
- Elk document krijgt een vast nummer per bedrijf: **DOC-jaar-volgnummer**. **[VOORSTEL]**

### Documentdetail

- Status, soort, waar het document getoond wordt ("Getoond in: Bibliotheek, Bedrijfsprofiel · overal hetzelfde document DOC-…"), herkomst en laatste wijziging.
- **Geldende versie** met download en "tonen" (pdf en foto's in de browser).
- **Versielijst** (beheerders): versienummer met optioneel eigen label, status (Geldende versie, Vervangen, Concept, Geschrapt), bestand, korte vingerafdruk van de inhoud (SHA-256), wat er gewijzigd is, wie oplaadde en wie definitief maakte.
- **Nieuwe versie opladen** met optioneel eigen versielabel (bv. "2.1" of "rev. B") en "wat is er gewijzigd?", als concept of meteen definitief.
- Een gewone gebruiker ziet enkel de **geldende versie**. **[VASTGELEGD door Rob, 14/12/2026]**
- **Concept definitief maken** of **schrappen**.
- **Gegevens wijzigen** (titel, soort, omschrijving, herzieningsdatum, vertrouwelijk, ook tonen in). Dat zijn actuele gegevens; de versies veranderen niet. Wijzigingen staan in het activiteitenlog.
- **Laten vervallen** (niet meer geldig, met optionele reden) en **opnieuw in gebruik nemen**.

### Bedrijfsprofiel: basisdocumenten

- Onderaan het bedrijfsprofiel staat een blok **Basisdocumenten**: documenten waarbij "Ook tonen in: Bedrijfsprofiel" gekozen is (bv. arbeidsreglement, onthaalbrochure). Het is dezelfde tabel en hetzelfde document als in de bibliotheek, geen kopie. Een nieuwe versie is meteen op beide plaatsen zichtbaar. **[VOORSTEL]** In stap 7 bouwen beleidsverklaring en andere profielonderdelen hierop verder.

## Hoe versies werken **[VOORSTEL]**

| Begrip | Betekenis |
|---|---|
| Concept | Nieuw opgeladen versie, nog niet vastgesteld. Enkel beheerders zien ze. Maximaal één concept tegelijk per document. |
| Definitief | Vastgesteld. Verandert **nooit** meer, ook niet via een omweg: de databank weigert elke wijziging. De titel op dat moment wordt mee vastgelegd. |
| Geldende versie | De hoogste definitieve versie. |
| Vervangen | Een oudere definitieve versie. Blijft bewaard en raadpleegbaar voor beheerders van de bibliotheek; gewone gebruikers zien enkel de geldende versie. **[VASTGELEGD door Rob, 14/12/2026]** |
| Versielabel | Optioneel eigen label van de klant naast het automatische nummer, bv. "v3 (rev. C)". Ligt vast zodra de versie definitief is. **[VASTGELEGD door Rob, 14/12/2026]** |
| Geschrapt | Een concept dat niet doorgaat. Blijft in de historiek voor beheerders; het bestand wordt niet meer vastgehouden. |

Status van het document als geheel: **Concept** (nog geen definitieve versie), **Geldig** (minstens één definitieve versie), **Vervallen** (ingetrokken, alleen-lezen tot het opnieuw in gebruik genomen wordt). Laten vervallen kan niet zolang er een concept openstaat: eerst definitief maken of schrappen, zodat niets ongemerkt verdwijnt.

Elke versie is één bestand uit de bestandsopslag van stap 2. Het bestand wordt niet gekopieerd; het bestandsgebruik "document_versie" zorgt dat het niet verwijderd kan worden zolang de versie concept of definitief is.

## Rechten

| Recht | Wie | Wat |
|---|---|---|
| bibliotheek.lezen | alle rollen | De geldende versie van niet-vertrouwelijke, niet-vervallen documenten bekijken en downloaden. **[VASTGELEGD]** |
| bibliotheek.beheren | bedrijfsadmin, consultant, preventiemedewerker | Alles zien (alle versies, concepten, vertrouwelijke en vervallen documenten), opladen, nieuwe versies, definitief maken, schrappen, gegevens wijzigen, laten vervallen. **[VASTGELEGD door Rob, 14/12/2026]** ook de preventiemedewerker mag definitief maken. |
| bibliotheek.instellingen | bedrijfsadmin, consultant | Documentsoorten beheren. **[VOORSTEL]**, zoals bij de logboekcategorieën. |

- Een gewone gebruiker ziet een document pas zodra er een definitieve versie is. Zonder dat recht verklapt KIS niet dat een document of concept bestaat ("niet gevonden").
- Ook de bestandslink (/bestanden/…) controleert deze regels: een gewone gebruiker opent het bestand van een concept, een vervangen versie, een vertrouwelijk of een vervallen document niet, ook niet met de rechtstreekse link.
- De bibliotheek is een basismodule (altijd in het abonnement), zoals voorgesteld in het fundamentdocument.

## Soorten documenten **[VASTGELEGD door Rob, 14/12/2026: op maat van de klant, KIS geeft een basis mee]**

Elk bedrijf krijgt de basislijst: Procedure, Werkinstructie, Beleidsverklaring, Risicoanalyse, Verslag, Rapport, Attest of keuringsverslag, Register, Formulier, Sjabloon (blanco), Andere. Via **Bibliotheek → Instellingen bibliotheek** pas je de lijst aan: toevoegen, hernoemen, volgorde, uit- en inschakelen (nooit verwijderen). Een uitgeschakelde soort is niet meer te kiezen; bestaande documenten behouden ze. "Sjabloon (blanco)" voedt het tabblad Blanco sjablonen en blijft altijd actief. De lijst is een hulpmiddel om te ordenen, geen opsomming van wettelijk verplichte documenten.

**Te herzien tegen** is een eigen herinneringsdatum. KIS legt geen wettelijke herzieningstermijnen op. Een verstreken datum krijgt het label "Verstreken". **[TE VALIDEREN]** Welke documenten een wettelijke herzieningstermijn hebben, wordt per hoofdstuk nagekeken voor we er iets automatisch aan koppelen.

## Regels die de databank zelf bewaakt

- Nummer, registratiejaar en herkomst van een document zijn onveranderlijk; het nummer wordt per bedrijf toegekend zonder dubbels.
- Versienummer, bestand en herkomst van een versie zijn onveranderlijk. Een nieuwe versie begint altijd als concept. Enkel concept → definitief of concept → geschrapt. Een definitieve of geschrapte versie kan op geen enkele manier meer wijzigen.
- Hoogstens één concept per document.
- Een vervallen document is alleen-lezen en krijgt geen nieuwe versies.
- Het bestand van een concept of definitieve versie kan niet verwijderd of losgekoppeld worden.
- Rijbeveiliging per bedrijf, geen verwijderrecht voor de app, alles in het activiteitenlog.

## Gegevensbescherming

- Documenten kunnen persoonsgegevens bevatten (bv. een risicoanalyse psychosociale aspecten, attesten op naam). Zet zulke documenten op **vertrouwelijk**: enkel beheerders van de bibliotheek zien ze.
- Bekijken en downloaden wordt niet gelogd (zoals beslist in stap 2).
- **[TE VALIDEREN]** Bewaartermijnen voor documenten: nog niet bepaald. Er bestaat geen definitieve verwijdering; die komt later via bewaarbeheer.

## Hoe je het kan proberen

1. Meld je aan als bedrijfsadmin of preventiemedewerker en kies het bedrijf.
2. Open **Bibliotheek** en laad een pdf op met titel "Arbeidsreglement", "Ook tonen in: Bedrijfsprofiel" en "Meteen definitief".
3. Open het document. Laad een tweede pdf op als nieuwe versie (concept) met een korte wijziging. Klik **Definitief maken**: v2 wordt de geldende versie, v1 staat op "Vervangen" en blijft downloadbaar.
4. Open **Bedrijfsprofiel**: onderaan staat hetzelfde document (zelfde nummer, versie v2).
5. Laad een document op als concept, meld je aan als gewone gebruiker: het concept staat niet in de lijst. Maak het definitief: nu wel.
6. Tabblad **Blanco sjablonen**: laad een leeg Word-formulier op.

## Getest

- 15 automatische tests in `tests/documenten.test.ts`, samen 108 tests groen, plus lint, typecontrole en build.
- Bewezen: niets bewaard zonder titel of bestand; concept onzichtbaar voor gewone gebruikers; maximaal één concept; oudere definitieve versie blijft openen met haar eigen inhoud; definitieve versie onwijzigbaar, ook rechtstreeks in de databank; bestand van een versie niet verwijderbaar; geschrapt concept geeft het bestand vrij; vervallen document alleen-lezen en onzichtbaar voor gewone gebruikers (ook via bestandslink); vertrouwelijk document onzichtbaar, ook in zoeken; bibliotheek en bedrijfsprofiel geven exact hetzelfde document en dezelfde versie (één rij in de databank); sjablonen apart; zoeken op nummer; strikte scheiding tussen bedrijven (ook via id en bestandslink); nummering per bedrijf; activiteitenlog; geen verwijderrecht.
- In de browser doorlopen als preventiemedewerker en als gewone gebruiker (stappen 2 tot 5 hierboven).

## Antwoorden van Rob (14/12/2026)

1. Preventiemedewerker mag documenten definitief maken: **ja** (zo gebouwd).
2. Gewone gebruiker ziet **enkel de geldende versie** (gebouwd, ook voor de bestandslink).
3. **Centrale KIS-sjablonen: ja.** Enkel kleur en logo worden afgestemd op de klant. Komt samen met procedures (stap 12); het logo van de klant komt in het bedrijfsprofiel deel II (stap 7).
4. **Eigen versielabel per klant** (gebouwd: optioneel label per versie naast het automatische nummer).
5. **Soorten zelf aan te passen op maat van de klant, met basislijst van KIS** (gebouwd).
6. Verstreken herzieningsdatum in de preventieagenda: **ja, als optie in de instellingen**. Komt bij de preventieagenda (stap 9).

## Open vragen

1. Wie beheert de documentsoorten? Voorstel: enkel bedrijfsadmin en consultant, zoals de logboekcategorieën. Ook de preventiemedewerker?
