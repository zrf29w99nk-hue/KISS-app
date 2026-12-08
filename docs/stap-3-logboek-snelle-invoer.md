# Stap 3: logboek met snelle invoer

Versie 0.2, 8 december 2026. Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt.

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
| vertrouwelijk | Ja/nee, standaard nee. Zie "Rechten en zichtbaarheid". |
| bronkanaal | `web` nu. Voorzien: `app`, `spraak`, `import` (latere werknemersapp en spraakherkenning). |
| status | Nieuw, In verwerking, Verwerkt. In deze stap altijd Nieuw; wijzigen komt in stap 4. |
| aangemaakt op/door | Registratietijdstip en auteur. Onveranderlijk. |
| gewijzigd op/door | Laatste aanvulling. |
| laatste activiteit | Laatste inhoudelijke wijziging of bijlagewijziging. Bekijken telt niet. Basis voor archivering na inactiviteit in stap 4. |

- **Bijlagen** zijn gewone bestanden uit stap 2, gekoppeld via het bestandsgebruik `logboekitem`. Niet gekopieerd. Zolang een bijlage aan een item hangt, kan het bestand niet verwijderd worden. Loskoppelen beëindigt het gebruik; het bestand en de historiek blijven bewaard.
- **Geen verwijderfunctie.** De app heeft zelfs technisch geen verwijderrecht op logboekitems. Verwijderregels volgen in stap 4 (fundament §5 vraag 5).
- **Koppelingen** naar dossiers, acties en agenda (fundament laag C) komen in stap 4; het item heeft daarvoor al een vaste sleutel per bedrijf.

## Rechten en zichtbaarheid

**[VASTGELEGD door Rob, 8/12/2026]** Iedereen met toegang tot het bedrijf ziet alle logboekitems, behalve items die als **vertrouwelijk** gemarkeerd zijn.

- Bij snelle invoer staat onder de titel een vinkje "Vertrouwelijk" (bv. persoonsgegevens of details van een ongeval). Het blijft optioneel.
- Een vertrouwelijk item zien enkel de invoerder en wie het recht `logboek.vertrouwelijk_lezen` heeft: preventiemedewerker, bedrijfsadmin en consultant. **[VOORSTEL]** welke rollen dit recht krijgen.
- Voor anderen bestaat het item niet: niet in de lijst, niet in zoekresultaten, en via een rechtstreekse link "niet gevonden". De bijlagen openen ook niet.
- Het vinkje kan later aan- of afgezet worden door wie het item mag aanvullen.

| Rol | Zien | Aanvullen |
|---|---|---|
| Gebruiker | Alle items, behalve vertrouwelijke van anderen | Eigen items, zolang ze de status Nieuw hebben |
| Preventiemedewerker | Alle items, ook vertrouwelijke | Alle items |
| Bedrijfsadmin, consultant | Alle items, ook vertrouwelijke | Alle items |

- Bijlagen: wie een item mag zien, kan ook de bijlagen openen, ook als iemand anders ze toevoegde.
- De bedrijfsscheiding zit in de databank (rijbeveiliging). De zichtbaarheid binnen een bedrijf controleert de app bij elke opvraging en wijziging (getest).
- **[VRAAG]** voor stap 10 (meldingen): krijgt de bedrijfsadmin automatisch toegang tot vertrouwelijke items en ongevalsdetails, of moet dat apart toegekend worden (fundament §5 vraag 8)? Nu: automatisch.

## Beslissingen en voorstellen

1. **Categorieën [VASTGELEGD]:** Vaststelling, Suggestie, Incident of ongeval, Melding, Vraag, Agendapunt, Andere. In stap 4 worden ze per bedrijf instelbaar.
2. **Bijlagen per keer [VASTGELEGD]:** maximaal 10 bestanden en samen 100 MB; elk bestand blijft maximaal 25 MB.
3. **Aanvullen door de melder** enkel zolang het item Nieuw is. Daarna enkel door een verwerker, zodat wat beoordeeld wordt niet meer ongemerkt verschuift.

## Hoe kan je het proberen?

1. Meld je aan en kies een bedrijf. Het beginscherm toont de snelle invoer.
2. Typ enkel een titel en klik **Bewaren in logboek**. Je krijgt een nummer (LB-2026-0001) en het item staat onder "Mijn laatste invoer".
3. Open **Meer toevoegen**, vul tekst en categorie in en kies een foto of pdf. Bewaar en open het item via de link.
4. Probeer zonder titel te bewaren, ook met een bijlage: dat lukt niet.
5. Ga naar **Logboek**, zoek op een woord of op het nummer, filter op categorie.
6. Bewaar een item met het vinkje "Vertrouwelijk". Geef een tweede account de rol Gebruiker: dat account ziet je gewone items wel, het vertrouwelijke niet. Jij als admin ziet alles.
7. Wijzig een item en bekijk daarna **Activiteitenlog**: titel oud en nieuw staan erin.

## Wat getest is

Automatische tests (tests/logboek.test.ts, 20 tests; in totaal 55 tests groen): titel verplicht (app en databank), geen bijlage zonder titel, alles-of-niets bij een fout bestand, unieke nummers bij gelijktijdige invoer, nummers per bedrijf, zichtbaarheid van vertrouwelijke items (lijst, zoeken, detail en bijlagen), zoeken enkel in het actieve bedrijf, aanvullen per rol en status, activiteitenlog, onveranderlijk nummer en auteur, geen verwijderrecht, rijbeveiliging, bijlagen toevoegen/loskoppelen en openen. Daarnaast in de browser nagelopen: snelle invoer met en zonder bijlage, detail, zoeken als admin.

## Wat ontbreekt nog

- Verwerken (statussen), koppelen, archiveren, verwijderen, jaarcijfers en categoriebeheer: stap 4.
- Fijnere afscherming van gevoelige gegevens binnen een item (bv. enkel de ongevalsdetails afschermen): stap 10 (meldingen).
- Foto rechtstreeks met de camera, fotoannotaties en mobiele invoer: later (werknemersapp).
- Inhoudelijke historiek voor gebruikers ("wie wijzigde wat" zichtbaar bij het item): stap 4. Nu enkel in het technisch log voor admins.
- Paginering: de lijst toont de 200 recentste resultaten.
