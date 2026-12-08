# Stap 3: logboek met snelle invoer

Versie 0.1, 8 december 2026. Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt.

Afbakening volgens het fundamentdocument (§3, stap 3): beginscherm met snelle invoer (titel, tekst, categorie, bijlagen), logboeklijst, detail, aanvullen, zoeken en filteren. Dashboard en agenda blijven lege vakken. Klaar wanneer: een item met alleen een titel bewaard wordt, zonder titel niets bewaard wordt (ook niet met bijlage), en zoeken enkel items van het actieve bedrijf vindt.

Niet in deze stap (wel voorbereid): statussen wijzigen, archivering, koppelingen, gebeurtenissenhistoriek, jaarcijfers, verwijderen, instelbare categorieën. Dat is stap 4.

## Wat werkt

- **Snelle invoer op het beginscherm.** Eén veld zichtbaar: de titel. Onder "Meer toevoegen" staan tekst, categorie en bestanden of foto's. Na bewaren is het formulier meteen leeg voor het volgende item, met het nummer en een link. **[VASTGELEGD]** titel verplicht, al de rest optioneel; geen verantwoordelijke, deadline, prioriteit of bestemming.
- **Zonder titel niets bewaard, ook geen bijlage.** De titel wordt gecontroleerd vóór er een bestand wordt opgeslagen. Spaties alleen tellen niet als titel. Ook de databank zelf weigert een lege titel. **[VASTGELEGD]**
- **Alles of niets.** Een item met bijlagen wordt in één keer bewaard. Is één bestand fout (verkeerd type, te groot), dan wordt niets bewaard en krijg je een duidelijke boodschap.
- **Leesbaar nummer per bedrijf en jaar**, bv. `LB-2026-0042`. De databank kent het toe (ook bij gelijktijdige invoer nooit dubbel) en het kan nadien niet meer wijzigen. Het dient later als herkomstvermelding in dossiers. **[VOORSTEL]** (fundament §2 regel 5)
- **Logboeklijst** (menu Logboek): nummer, titel, categorie, status, ingevoerd door, datum, aantal bijlagen. Zoeken in titel en tekst of op nummer (`LB-2026-0042` of `2026-42`), filteren op categorie (ook "zonder categorie"), status en "enkel mijn items".
- **Detailpagina** per item: alle gegevens, bijlagen openen of tonen, bijlagen toevoegen of loskoppelen, titel/tekst/categorie aanvullen.
- **Mijn laatste invoer** op het beginscherm: je 5 recentste items.
- **Technisch activiteitenlog:** elke invoer en wijziging staat erin met oud en nieuw per veld (databanktrigger, zoals in stap 2).

## Gegevensmodel

| Veld | Uitleg |
|---|---|
| bedrijf | Elk item hoort bij precies één bedrijf (rijbeveiliging in de databank). |
| jaar + volgnummer | Het leesbare nummer. Gezet door de databank, onveranderlijk. Jaar volgens Belgische tijd. |
| titel | Verplicht, max. 200 tekens. |
| tekst | Optioneel, max. 20.000 tekens. |
| categorie | Optioneel. |
| bronkanaal | `web` nu. Voorzien: `app`, `spraak`, `import` (latere werknemersapp en spraakherkenning). |
| status | Nieuw, In verwerking, Verwerkt. In deze stap altijd Nieuw; wijzigen komt in stap 4. |
| aangemaakt op/door | Registratietijdstip en auteur. Onveranderlijk. |
| gewijzigd op/door | Laatste aanvulling. |
| laatste activiteit | Laatste inhoudelijke wijziging of bijlagewijziging. Bekijken telt niet. Basis voor archivering na inactiviteit in stap 4. |

- **Bijlagen** zijn gewone bestanden uit stap 2, gekoppeld via het bestandsgebruik `logboekitem`. Niet gekopieerd. Zolang een bijlage aan een item hangt, kan het bestand niet verwijderd worden. Loskoppelen beëindigt het gebruik; het bestand en de historiek blijven bewaard.
- **Geen verwijderfunctie.** De app heeft zelfs technisch geen verwijderrecht op logboekitems. Verwijderregels volgen in stap 4 (fundament §5 vraag 5).
- **Koppelingen** naar dossiers, acties en agenda (fundament laag C) komen in stap 4; het item heeft daarvoor al een vaste sleutel per bedrijf.

## Rechten en zichtbaarheid

**[VOORSTEL, voorgelegd aan Rob]** (fundament §5 vraag 4): via snelle invoer kan iemand een ongeval met gevoelige details ingeven. Daarom:

| Rol | Zien | Aanvullen |
|---|---|---|
| Gebruiker | Enkel eigen items | Eigen items, zolang ze de status Nieuw hebben |
| Preventiemedewerker | Alle items van het bedrijf | Alle items |
| Bedrijfsadmin, consultant | Alle items van het bedrijf | Alle items |

- Nieuw recht `logboek.alle_lezen` (preventiemedewerker, admin, consultant).
- Een item dat je niet mag zien, geeft "niet gevonden", ook via een rechtstreekse link. We verklappen niet dat het bestaat.
- Bijlagen: wie een item mag zien, kan ook de bijlagen openen, ook als een verwerker ze toevoegde. Wie het item niet mag zien, opent de bijlage ook niet.
- De bedrijfsscheiding zit in de databank (rijbeveiliging). De zichtbaarheid per rol binnen een bedrijf controleert de app bij elke opvraging en wijziging (getest).

## Voorstellen om te bevestigen

1. **Categorieën [VOORSTEL]:** Vaststelling, Idee of voorstel, Incident of ongeval, Melding, Vraag, Agendapunt, Andere. In stap 4 worden ze per bedrijf instelbaar.
2. **Bijlagen per keer [VOORSTEL]:** maximaal 10 bestanden en samen 100 MB; elk bestand blijft maximaal 25 MB (beslist in stap 2).
3. **Aanvullen door de melder** enkel zolang het item Nieuw is. Daarna enkel door een verwerker, zodat wat beoordeeld wordt niet meer ongemerkt verschuift.

## Hoe kan je het proberen?

1. Meld je aan en kies een bedrijf. Het beginscherm toont de snelle invoer.
2. Typ enkel een titel en klik **Bewaren in logboek**. Je krijgt een nummer (LB-2026-0001) en het item staat onder "Mijn laatste invoer".
3. Open **Meer toevoegen**, vul tekst en categorie in en kies een foto of pdf. Bewaar en open het item via de link.
4. Probeer zonder titel te bewaren, ook met een bijlage: dat lukt niet.
5. Ga naar **Logboek**, zoek op een woord of op het nummer, filter op categorie.
6. Geef een tweede account de rol Gebruiker. Dat account ziet enkel zijn eigen items; jij als admin ziet alles.
7. Wijzig een item en bekijk daarna **Activiteitenlog**: titel oud en nieuw staan erin.

## Wat getest is

Automatische tests (tests/logboek.test.ts, 19 tests; in totaal 54 tests groen): titel verplicht (app en databank), geen bijlage zonder titel, alles-of-niets bij een fout bestand, unieke nummers bij gelijktijdige invoer, nummers per bedrijf, zichtbaarheid per rol, zoeken enkel in het actieve bedrijf, aanvullen per rol en status, activiteitenlog, onveranderlijk nummer en auteur, geen verwijderrecht, rijbeveiliging, bijlagen toevoegen/loskoppelen en openen. Daarnaast in de browser nagelopen: snelle invoer met en zonder bijlage, detail, zoeken als admin.

## Wat ontbreekt nog

- Verwerken (statussen), koppelen, archiveren, verwijderen, jaarcijfers en categoriebeheer: stap 4.
- "Vertrouwelijk" markeren en afgeschermde gevoelige gegevens: afhankelijk van Robs antwoord op de zichtbaarheidsvraag, en uitgebreid in stap 10 (meldingen).
- Foto rechtstreeks met de camera, fotoannotaties en mobiele invoer: later (werknemersapp).
- Inhoudelijke historiek voor gebruikers ("wie wijzigde wat" zichtbaar bij het item): stap 4. Nu enkel in het technisch log voor admins.
- Paginering: de lijst toont de 200 recentste resultaten.
