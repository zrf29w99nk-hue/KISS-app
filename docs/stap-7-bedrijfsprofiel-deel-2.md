# KIS – Stap 7: Bedrijfsprofiel deel II

Versie 1.0 – 2026-12-14 – gebouwd na akkoord van Rob ("alle 8 ja" op het voorstel v0.1).

Legende: **[BESLIST]** keuze van Rob · **[VOORSTEL]** keuze van de bouwer, aan te passen · **[TE VALIDEREN]** inhoudelijk na te kijken door de preventieadviseur; KIS legt dit niet wettelijk vast.

## 1. Wat er bijkomt

| Onderdeel | Waar | Wat |
|---|---|---|
| Preventieorganisatie | Bedrijfsprofiel › Preventieorganisatie | Intern: de lopende rollen uit de groep "Interne preventieorganisatie", per vestiging (dezelfde toewijzingen, geen nieuwe invoer). Extern: externe organisaties met contactpersonen. |
| Noodorganisatie | Bedrijfsprofiel › Noodorganisatie | Noodrollen per vestiging (dezelfde toewijzingen) en praktische noodgegevens voor het hele bedrijf en per vestiging. |
| Organigram | Bedrijfsprofiel › Organigram | Boom uit "rapporteert aan" met functie en preventie-/noodrollen als label; "Nog niet ingedeeld" onderaan. Afdrukvriendelijk. |
| Logo en huisstijl | Bedrijfsprofiel › Logo en huisstijl | Logo (PNG/JPG, max. 2 MB) en één huisstijlkleur. Het logo staat ook bovenaan naast de bedrijfsnaam. |
| Beleidsverklaring | Bedrijfsprofiel › Overzicht (bovenaan) | Document van soort "Beleidsverklaring" uit de bibliotheek, met versies en ondertekening. |

## 2. Regels

### Externe organisaties en contactpersonen
- Soorten **[BESLIST, TE VALIDEREN]**: externe dienst voor preventie en bescherming (EDPBW), externe dienst voor technische controles, verzekeraar arbeidsongevallen, sociaal secretariaat, hulpverleningszone/brandweer, andere.
- Rollen van contactpersonen **[VOORSTEL, TE VALIDEREN]**: preventieadviseur (specialisatie als vrije tekst), arbeidsarts, accountbeheerder/dossierbeheerder, contactpersoon, andere.
- Een organisatie of contact wordt nooit verwijderd: **beëindigen** met een einddatum. Een organisatie beëindigen beëindigt ook haar lopende contactpersonen. Bij een beëindigde organisatie kan geen nieuw contact meer.
- Externe contactpersonen zijn geen personen van het bedrijf en staan niet in het organigram. Enkel werkgegevens.
- Iedereen die het bedrijfsprofiel mag zien, ziet ook de werkgegevens van externe contactpersonen. **[BESLIST]**
- Ondernemingsnummer: dezelfde controle als bij het bedrijf (vorm + controlegetal, niet of het in de KBO bestaat).

### Noodorganisatie
- De rol "Lid eerste interventieploeg (brand, evacuatie)" is opgesplitst in **Brandbestrijding (eerste interventie)**, **Evacuatie (verantwoordelijke of begeleider)** en **Coördinator noodplan**. **[BESLIST]** Bestaande toewijzingen met de oude rol blijven zichtbaar en geldig; de oude rol kan niet meer nieuw toegekend worden (ook de databank weigert het). Beëindig ze en ken de nieuwe rol toe.
- Praktische noodgegevens (verzamelplaats, EHBO-koffer/-lokaal, belangrijke nummers) als vrije tekst, voor het hele bedrijf en per vestiging (niet per afdeling). **[BESLIST]**
- KIS toont wat ingevuld is en zegt "Geen toewijzing" waar niemand staat. KIS beoordeelt niet of aantallen, opleidingen of de organisatie wettelijk volstaan. **[TE VALIDEREN]**

### Organigram
- Enkel op basis van "rapporteert aan" bij de persoon (expliciete relatie, nooit afgeleid uit functietitels). **[BESLIST]**
- Eén boom voor het hele bedrijf, geen slepen: wijzigen gebeurt bij de persoon. **[BESLIST]** Kringen zijn onmogelijk (databank, sinds het rechtenmodel).

### Logo en huisstijl
- Logo: enkel PNG of JPG, max. 2 MB. **Geen SVG** (kan code bevatten). Type wordt gecontroleerd op extensie én inhoud.
- Een vervangen of weggehaald logo blijft als bestand bewaard (historiek, activiteitenlog). Het huidige logo is te openen voor iedereen met toegang tot het bedrijf (het staat in de kopbalk); een vroeger logo niet.
- Eén huisstijlkleur (#rrggbb). **[BESLIST]** Gebruik in sjablonen en exports volgt in stap 12 en 14 (beslist: centrale KIS-sjablonen, enkel kleur en logo per klant).

### Beleidsverklaring
- Geen apart systeem: een document van soort "Beleidsverklaring" in de bibliotheek, getoond in het bedrijfsprofiel. Bestaat er nog geen, dan maakt "Beleidsverklaring opladen" het document aan; daarna komen er versies bij hetzelfde document.
- Per versie optioneel **ondertekend door** (persoon uit het profiel) en **datum van ondertekening** (niet in de toekomst). **[BESLIST]** In te vullen bij het opladen of bij het definitief maken; daarna onveranderlijk zoals de rest van een definitieve versie.
- Zichtbaarheid volgt de bibliotheek: gewone gebruikers zien de geldende versie, beheerders van de bibliotheek ook oudere versies en concepten. KIS beoordeelt de inhoud niet.

### Rechten
- Alles valt onder de module **Bedrijfsprofiel**: zien = bekijken, bewerken = wijzigen. De beleidsverklaring opladen vraagt "bewerken" op de **Bibliotheek**.

## 3. Techniek

- Migraties **0018** (tabellen/kolommen) en **0019** (regels): `externe_organisatie`, `externe_contact` (rijbeveiliging per bedrijf, geen verwijderrecht, activiteitenlog), kolommen op `bedrijf` (huisstijl_kleur, logo_bestand_id, nood_*), op `organisatie_eenheid` (nood_*, enkel vestiging) en op `document_versie` (ondertekend_door_id, ondertekend_op).
- Logo: verwijzende sleutel naar `bestand(id, bedrijf_id)`, trigger controleert PNG/JPG en niet verwijderd; gebruik geregistreerd als `bestand_gebruik` "bedrijf_logo".
- Code: `src/kern/profiel-deel2.ts`, regels in `src/kern/profiel-regels.ts`, pagina's onder `src/app/bedrijfsprofiel/{preventie,nood,organigram,huisstijl}`.
- Tests: `tests/profiel-deel2.test.ts` (10 tests), totaal 126 tests groen.

## 4. Hoe uitproberen (lokaal)

1. Bedrijfsprofiel › Logo en huisstijl: logo opladen, kleur kiezen. Het logo verschijnt bovenaan.
2. Personen: bij enkele personen "rapporteert aan" invullen; kijk naar Organigram.
3. Personen: rollen Brandbestrijding, Evacuatie, Hulpverlener toekennen (eventueel per vestiging); kijk naar Noodorganisatie en vul de noodgegevens in.
4. Preventieorganisatie: externe dienst toevoegen met arbeidsarts en preventieadviseur; daarna eens beëindigen en "Ook beëindigde tonen".
5. Overzicht: beleidsverklaring opladen met ondertekening; later een nieuwe versie, de oude blijft bij "Alle versies".

## 5. Wat ontbreekt nog / later

- Opleidingen en attesten van hulpverleners en interventieploeg: module Kwalificaties (fase 2).
- Organigram als PDF-export: stap 14.
- Gebruik van logo en kleur in sjablonen/exports: stap 12 en 14.
- Eventuele eigen (niet-wettelijke) checklist "wat is nog niet ingevuld": nog te beslissen.
