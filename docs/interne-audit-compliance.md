# Interne audit: Compliance audit

Versie 1.0, 16/12/2026. Gebouwd na akkoord van Rob op voorstel v0.1 (11 vragen).
Labels: **BESLIST** (Rob besliste), **KEUZE** (bouwkeuze, Rob kan ze nog aanpassen), **TE VALIDEREN** (inhoud of regelgeving die Rob moet nakijken).

## Waarvoor

De compliance audit is het eerste submenu van de Interne audit. Ze toetst het bedrijf aan een checklijst met eisen per boek van de Codex welzijn op het werk. Elke NOK wordt een actie. Die acties komen in het GPP en het JAP (stap 8). Zo is de audit de basis van het preventieplan.

## Wat er gebouwd is

### Menu en rechten
- Module **Interne audit** (slug `audit`) is nu beschikbaar en hoort bij de basismodule. **BESLIST** (antwoord 10)
- Tabbladen: Compliance audit, VCA-audit (later), FOD compliance (later). **BESLIST** (antwoord 2)
- Rechten: `audit.lezen` (zien), `audit.beheren` (bewerken), `audit.instellingen` (enkel admin, eigen eisen).
- Wie de audit mag bewerken, mag vanuit een eis een actie maken, ook zonder bewerkrecht op Acties, GPP en JAP. Meteen in een plan zetten vraagt wel dat bewerkrecht. **BESLIST** (antwoord 9)

### Centrale checklijst (KIS-beheer)
- Eén checklijst voor alle klanten, met versies. Beheer via KIS-beheer › Checklijst compliance audit. **BESLIST** (antwoord 3)
- Een gepubliceerde versie wijzigt niet meer. Wijzigen gebeurt in een nieuwe conceptversie (kopie van de laatste). Na publicatie volgen de concepten van alle bedrijven automatisch. Geopende en afgesloten audits houden hun versie.
- Versie 1 bevat 104 eisen over boek I tot X (I 37, II 11, III 13, IV 8, V 7, VI 7, VII 2, VIII 7, IX 5, X 7), met per eis een actievoorstel en toelichting.
- De inhoud komt uit het voorbeeldwerkboek, herschreven zonder verwijzingen naar portalen, klantenzones of externe documenten. Klantgegevens en de vaststellingen "buiten de checklijst" uit het werkboek zijn niet overgenomen. **BESLIST** (antwoord 1)
- **TE VALIDEREN:** de inhoud van alle 104 eisen en actievoorstellen (juistheid, actualiteit van de wetgeving, formulering). Rob kan dat rechtstreeks in een conceptversie 2 aanpassen en publiceren.

### Eigen eisen per bedrijf
- Een admin voegt eigen eisen toe (Interne audit › Instellingen). Ze komen meteen in het concept van de volgende audit en in elke audit daarna. Uitschakelen haalt ze uit het concept; afgesloten audits behouden ze. **BESLIST** (antwoord 4)

### Cyclus van een audit
1. **Concept**: de eerste audit start je zelf. Het concept volgt automatisch de nieuwste checklijst en eigen eisen. Je kan auditoren, omvang, GPP en JAP invullen en bewijsdocumenten koppelen.
2. **Geopend**: bij het openen worden de eisen nog één keer bijgewerkt. Daarna beoordeel je elke eis met OK, NOK of NVT en een vaststelling.
3. **Afgesloten**: met datum (niet in de toekomst) en vermelding. KIS bewaart een vaste momentopname (versie) en maakt meteen het concept voor de volgende audit, met het vorige resultaat bij elke eis.
- Nieuwe eisen staan als "nog te beoordelen" met het label "Nieuw". Bij eisen met een vorig resultaat kan je dat bevestigen, per eis, per boek of alles samen. Dat is een bewuste beoordeling: naam en datum worden bewaard. **BESLIST** (antwoord 5)
- Vaststellingen buiten de checklijst kunnen in een geopende audit en gaan mee naar de volgende audit om opnieuw te beoordelen.
- **Heropenen** kan met een verplichte reden. Opnieuw afsluiten geeft een nieuwe versie met een nieuwe datum; de vorige versie blijft bewaard. **BESLIST** (antwoord 7)
  - **KEUZE:** heropenen kan enkel zolang de volgende audit nog een concept is. Daarna zou de volgende audit op een niet-definitief resultaat steunen.

### Afsluiten blokkeert bij
- een NOK zonder actie (een geschrapte actie telt niet). NVT blokkeert niet. **BESLIST** (antwoord 6)
- **KEUZE:** een eis die nog niet beoordeeld is. Zo is een afgesloten audit altijd volledig. Rob besliste dit niet expliciet.

### Van eis naar actie, GPP en JAP
- Op de eispagina: "Nieuwe actie voor deze eis", vooraf ingevuld met het actievoorstel en het Codexboek van de eis. De actie krijgt een vaste herkomstvermelding (auditnummer, eis, resultaat, vaststelling) die zichtbaar is op de actie, met een link terug naar de eis.
- Of een bestaande lopende actie koppelen (bv. uit de vorige audit of het logboek).
- Bij elke eis zie je de acties van de vorige audit met hun stand van vandaag.
- Het blok "Acties uit deze audit" toont alle acties en laat ze in een GPP of JAP opnemen (bewerkrecht GPP/JAP). Het gepland jaar volgt de bestaande regel van stap 8 (prioriteit).

### Resultaat
- Telling per boek en in totaal: OK, NOK, NVT, te beoordelen en **percentage conform = OK / (OK + NOK)**. NVT en vervallen eisen tellen niet mee. Het percentage is een hulpmiddel, geen wettelijk oordeel. **BESLIST** (antwoord 8)

### Bewijs
- Per eis een document uit de bibliotheek of een logboekitem koppelen. Wie het document niet mag zien, ziet enkel dat er een document gekoppeld is.
- **KEUZE:** geen losse bijlagen of foto's per eis. Gebruik daarvoor het logboek of de bibliotheek. Kan later toegevoegd worden.

### Traceerbaarheid
- Historiek per audit (aangemaakt, gewijzigd, geopend, beoordeeld, afgesloten, heropend met reden, vaststellingen) en het algemene activiteitenlog.
- Afgesloten versies zijn onveranderlijk; de databank bewaakt de regels (niet enkel het scherm).

## Technisch
- Migraties `0025_interne_audit` en `0026_interne_audit_regels` (tabellen, triggers, RLS, seed checklijst versie 1).
- Kern: `src/kern/audit.ts`, `src/kern/audit-regels.ts`, `src/kern/checklijst.ts`. Schermen: `src/app/audit/…`, `src/app/beheer/checklijst/…`, acties in `src/app/audit-acties.ts`.
- Tests: `tests/audit.test.ts` (17 tests). Volledige suite: 174 tests groen.

## Later
- VCA-audit en FOD compliance als bijkomende auditsoorten (zelfde werking, eigen checklijst).
- Eventueel bijlagen of foto's per eis.
- Directiebeoordeling (Rob geeft nog info) kan de auditresultaten gebruiken.
