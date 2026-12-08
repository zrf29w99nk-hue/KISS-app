# Stap 4: logboek, verwerking, archief en jaarcijfers

Versie 0.3, 8 december 2026 (alle antwoorden van Rob verwerkt). Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt.

Afbakening volgens het fundamentdocument (§3, stap 4): statussen, gebeurtenissenhistoriek, koppelvoorbereiding, archivering (handmatig en automatisch), herstel, verwijderregels en jaarcijfers. Klaar wanneer: de jaarcijfers kloppen op een testset met gekende uitkomst en archiveren de achterstand niet verandert. Beide zijn getest.

Niet in deze stap: definitieve verwijdering en bewaarbeheer, de wekelijkse herinneringsmail, een scherm om te koppelen (de doelhoofdstukken bestaan nog niet) en categoriebeheer per bedrijf (zie vraag 4).

## Wat werkt

- **Verwerken.** Op de detailpagina van een item kiest een verwerker (preventiemedewerker, bedrijfsadmin, consultant) een nieuwe status: Nieuw, In verwerking of Verwerkt, met een optionele toelichting (bv. de gekozen vervolgstap). Terugzetten (heropenen) kan ook. Een toelichting is niet verplicht. Zet je een item op Verwerkt, dan noteert KIS **automatisch naar welke hoofdstukken** het op dat moment gekoppeld is ("verwerkt naar: Meldingen MEL-2026-0003"), of "nog geen hoofdstuk gekoppeld". Dat staat in de historiek en bij de status. **[VASTGELEGD door Rob, 8/12/2026]** Zolang meldingen, acties en agenda niet gebouwd zijn, staat er dus nog "nog geen hoofdstuk gekoppeld". **[VASTGELEGD]** "Verwerkt" betekent beoordeeld en vervolgstap bepaald, niet dat een actie uitgevoerd is; dat staat ook op het scherm.
- **Werklijst.** De lijst toont standaard enkel items die niet gearchiveerd zijn. Nieuwe filters: status "Nog te verwerken" (Nieuw en In verwerking samen) en Archief (werklijst, enkel archief, alles). Wie zoekt op een woord of nummer, zoekt standaard ook in het archief. **[VASTGELEGD]** gearchiveerde items blijven doorzoekbaar.
- **Handmatig archiveren** met optionele reden, en **herstellen**. Herstellen start een nieuwe activiteitsperiode. Status en koppelingen blijven bij archiveren behouden. **[VASTGELEGD]**
- **Automatisch archiveren** na 365 dagen zonder activiteit. Activiteit = inhoudelijke wijziging, bijlage toevoegen of loskoppelen, statuswijziging, nieuwe koppeling, herstel. Bekijken en archiveren tellen niet. **[VASTGELEGD]** De controle gebeurt telkens het logboek of de jaarcijfers geopend worden; later ook dagelijks op de server via `npm run kis:archiveer`.
- **Archieftermijn instelbaar** door preventiemedewerker, bedrijfsadmin of consultant: Logboek, link "Instellingen logboek" (30 tot 3650 dagen). **[VASTGELEGD]** principe en wie (Rob, 8/12/2026), **[VOORSTEL]** grenzen.
- **Verwijderen** (gewone verwijderfunctie) als markering: nummer, historiek en bijlagen blijven bewaard, niets verdwijnt fysiek. Een gekoppeld item kan niet verwijderd worden; de databank weigert het zelf. **[VASTGELEGD]** Een verwerker kan een verwijdering ongedaan maken.
- **Historiek** per item, zichtbaar voor iedereen die het item mag zien: ingevoerd, aangevuld (welke velden, niet de inhoud), bijlage toegevoegd of losgekoppeld, status van/naar met toelichting, gearchiveerd (handmatig of automatisch), hersteld, gekoppeld, ontkoppeld, verwijderd. Automatische handelingen staan op naam van "KIS (automatisch)".
- **Jaarcijfers** (Logboek, link "Jaarcijfers", enkel voor verwerkers), per jaar te kiezen, met de definitie naast elk cijfer.
- **Koppelingen voorbereid.** Eén algemene koppeltabel (bron, doel, wie, wanneer, ontkoppeld). Op de detailpagina staat "Nog geen koppelingen". De hoofdstukken meldingen, acties en agenda zullen deze tabel gebruiken.

## Regels die de databank zelf bewaakt

- De historiek wordt enkel door databanktriggers geschreven. De app kan ze lezen, niet schrijven, wijzigen of wissen. Ze heeft bewust geen verwijzende sleutel naar het item, zodat ze (en de jaarcijfers) ook een latere definitieve verwijdering overleeft.
- Een gearchiveerd item kan inhoudelijk en qua status niet wijzigen tot het hersteld is (**[VASTGELEGD door Rob, 8/12/2026]**). Een verwijderd item kan niets meer, behalve "ongedaan maken".
- Verwijderen van een gekoppeld item: geweigerd. Koppelen aan een verwijderd item: geweigerd.
- Een nieuwe koppeling haalt een gearchiveerd item automatisch uit het archief en telt als activiteit. **[VOORSTEL]** (vraag 3)
- Bij automatische archivering is het archieftijdstip het moment waarop de termijn verstreek, niet het moment waarop iemand toevallig het logboek opende. Zo hangen de jaarcijfers niet af van wanneer de controle draait.
- Fysiek verwijderen blijft voor de app technisch onmogelijk (zoals in stap 3).
- Nieuwe tabellen hebben rijbeveiliging per bedrijf en staan in het technisch activiteitenlog.

## Jaarcijfers: definities **[VOORSTEL; punt "later verwijderd telt mee als nieuw" VASTGELEGD door Rob, 8/12/2026]**

Voor jaar J, per bedrijf, in Belgische tijd, berekend uit de historiek (niet uit de huidige toestand):

| Teller | Definitie |
|---|---|
| Nieuwe registraties | Items ingevoerd in J, ook als ze later verwijderd werden. Zo verandert een afgesloten jaar niet achteraf. |
| Verwerkte registraties | Items die in J **voor het eerst** de status Verwerkt kregen, ongeacht het registratiejaar. Heropenen en opnieuw verwerken telt niet dubbel. |
| Nog niet verwerkt op 31/12 | Items ingevoerd tot en met 31/12/J, op dat moment niet verwijderd en zonder status Verwerkt, **gearchiveerd of niet**. Voor het lopende jaar: de toestand vandaag. |
| · waarvan in het archief | Het deel van die achterstand dat op 31/12/J gearchiveerd was. Zo zie je hoeveel achterstand "weggeborgen" is. |
| Onverwerkt gearchiveerd | Items die in J gearchiveerd werden zonder status Verwerkt, elk item één keer, opgesplitst in automatisch en handmatig. |
| Verwijderd | Items verwijderd in J die op 31/12/J nog steeds verwijderd waren. Apart getoond, zodat niets ongemerkt verdwijnt. |

Vertrouwelijke items tellen mee (enkel aantallen). Een vaste testset over drie jaren met gekende uitkomst staat in `tests/logboek-verwerking.test.ts`.

## Rechten

| Handeling | Gebruiker | Preventiemedewerker | Bedrijfsadmin, consultant |
|---|---|---|---|
| Status wijzigen, archiveren, herstellen | Nee | Ja | Ja |
| Verwijderen | Eigen item, zolang Nieuw en niet gearchiveerd | Elk niet-gekoppeld item | Elk niet-gekoppeld item |
| Verwijdering ongedaan maken, verwijderde items zien | Nee | Ja | Ja |
| Historiek van een item zien | Als je het item mag zien | Ja | Ja |
| Jaarcijfers | Nee | Ja | Ja |
| Archieftermijn instellen (logboekinstellingen) | Nee | Ja | Ja |

**[VASTGELEGD door Rob, 8/12/2026]** verwijderen (de melder een eigen item zolang het Nieuw is, een verwerker elk niet-gekoppeld item) en logboekinstellingen (ook de preventiemedewerker, via het nieuwe recht `logboek.instellingen`). De bestaande regels voor vertrouwelijke items blijven gelden; een verwijderd item is voor een gewone gebruiker volledig onzichtbaar, ook de bijlagen.

## Vragen aan Rob

1. **Jaarcijfers.** BEANTWOORD (8/12/2026): een later verwijderd item telt mee als nieuwe registratie van dat jaar, met een aparte teller "Verwijderd".
2. **Verwijderen.** BEANTWOORD (8/12/2026): akkoord, de melder zolang Nieuw, een verwerker elk niet-gekoppeld item.
3. **Archief.** BEANTWOORD (8/12/2026): ja, pas wijzigen na herstel. Open: dat een nieuwe koppeling het automatisch herstelt, blijft een **[VOORSTEL]**.
4. **Categoriebeheer per bedrijf.** BEANTWOORD (8/12/2026): samen met het bedrijfsprofiel (stap 5).
5. **Toelichting bij Verwerkt.** BEANTWOORD (8/12/2026): niet verplicht; KIS vermeldt automatisch naar welk hoofdstuk het item verwerkt werd (zie "Wat werkt").
6. **Hoofdstukinstellingen.** BEANTWOORD (8/12/2026): ja, de preventiemedewerker mag de logboekinstellingen beheren.

## Hoe kan je het proberen?

1. Werk de databank bij: `npm run db:migrate` (migraties 0007, 0008 en 0009).
2. Open een logboekitem als bedrijfsadmin. Onderaan staat **Verwerking**: zet de status op In verwerking, daarna Verwerkt met een toelichting. Bekijk de **Historiek**.
3. Klik **Archiveren**. Het item verdwijnt uit de lijst; zet de filter Archief op "Enkel gearchiveerd" of zoek op een woord uit de titel: het item is er, met status Verwerkt.
4. Open het en klik **Herstellen uit archief**.
5. Open **Jaarcijfers** via de link boven de lijst. Archiveer een onverwerkt item en kijk opnieuw: "Nog niet verwerkt" blijft gelijk, "waarvan in het archief" stijgt.
6. Meld je aan als gewone gebruiker, voer een item in, open het en kies **Item verwijderen**. Het verdwijnt. Als admin vink je "Enkel verwijderde items" aan en maak je het ongedaan.
7. Wijzig de termijn via **Instellingen logboek** (bv. 30 dagen). Items die langer stil liggen, gaan bij het volgende openen van het logboek naar het archief.

## Wat getest is

Automatische tests (`tests/logboek-verwerking.test.ts`, 19 tests; in totaal 75 tests groen, waaronder "verwerkt naar" en het recht op logboekinstellingen): jaarcijfers op een vaste testset over drie jaren (heropenen, opnieuw archiveren, verwijderen en ongedaan maken, verwerkt gearchiveerd), archiveren verandert de achterstand niet, status wijzigen per rol met historiek, historiek zonder inhoud, archiveren en zoeken, archief alleen-lezen (app en databank), herstel met nieuwe activiteitsperiode, automatisch archiveren (bekijken telt niet, tijdstip = einde termijn, zonder persoon in het log), archieftermijn per bedrijf, koppeling herstelt uit archief, verwijderen per rol, gekoppeld item niet verwijderbaar (app en databank), bijlage van verwijderd item afgeschermd, historiek onveranderlijk en per bedrijf afgeschermd, jaarcijfers per bedrijf en enkel voor verwerkers. Daarnaast in de browser nagelopen: verwerken, archiveren, archieffilter, jaarcijfers, instellingen en verwijderen als gewone gebruiker.

## Wat ontbreekt nog

- Definitieve verwijdering en bewaarbeheer (bewust niet gebouwd; termijnen nog te bepalen en juridisch te valideren).
- Wekelijkse herinnering aan nog te verwerken items (bewust niet gebouwd).
- Een scherm om te koppelen: komt met meldingen (stap 10), acties (stap 8) en agenda (stap 9).
- Categoriebeheer per bedrijf: komt samen met het bedrijfsprofiel (stap 5).
- Een dagelijkse taak op de server voor `npm run kis:archiveer` (wanneer KIS online gaat). Lokaal volstaat de controle bij het openen.
- Export van de jaarcijfers (stap 14).
- Next.js meldt in ontwikkelmodus dat pagina's sneller kunnen laden met laadschermen; dat gold al vóór deze stap en raakt de werking niet.
