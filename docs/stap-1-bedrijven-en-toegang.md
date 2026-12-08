# Stap 1: bedrijven, accounts en toegang

Versie 0.1, 8 december 2026. Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt.

## Wat werkt

- Aanmelden met e-mail en wachtwoord (bibliotheek Better Auth; geen zelfgebouwde wachtwoordbeveiliging). Zelf registreren kan niet. **[VOORSTEL]**
- Nieuw account: krijgt een tijdelijk wachtwoord dat één keer getoond wordt en moet bij de eerste aanmelding een eigen wachtwoord kiezen (minstens 12 tekens). **[VOORSTEL]**
- Bedrijfskeuze na aanmelden. Het actieve bedrijf en je rol staan altijd bovenaan. **[VASTGELEGD]**
- Een account kan toegang hebben tot meerdere bedrijven; elke toegang is expliciet toegekend, met wie en wanneer. **[VASTGELEGD]**
- Bedrijfsinstellingen (bedrijfsnaam, gebruikers en toegang, overzicht modules): enkel voor bedrijfsadmin en consultant met beheerrecht. Ook via een rechtstreekse link krijgt een gewone gebruiker "Geen toegang". **[VASTGELEGD]**
- Rol wijzigen of toegang intrekken: de oude toegang blijft bewaard als historiek. De laatste beheerder van een bedrijf kan niet verdwijnen. **[VOORSTEL]**
- KIS-beheer: bedrijven aanmaken (met meteen een eerste beheerder) en modules (abonnement) per bedrijf aan- of uitzetten. Een KIS-beheerder ziet daardoor zelf géén bedrijfsgegevens. **[VOORSTEL]**
- Modules: logboek, bedrijfsprofiel en bibliotheek zijn basismodules en altijd aan; de rest volgt het abonnement. Een module buiten het abonnement is voor niemand bruikbaar, ook niet via een link. **[VASTGELEGD principe, VOORSTEL basispakket]**

## Rollen **[VOORSTEL]**

| Rol | Mag |
|---|---|
| Bedrijfsadmin | Alles binnen het bedrijf, ook instellingen en gebruikers |
| Consultant (met beheerrecht) | Zoals bedrijfsadmin, expliciet per bedrijf |
| Preventiemedewerker | Logboek invoeren en verwerken (vanaf stap 3 en 4) |
| Gebruiker | Logboekitems invoeren (vanaf stap 3) |

Rechten staan centraal in `src/kern/rechten.ts`. Rechten voor latere hoofdstukken komen erbij wanneer die gebouwd worden.

## Klantenscheiding

1. **Toegangslaag** (`src/kern/toegang.ts`): elke functie controleert zelf het recht en filtert op het actieve bedrijf. Bij elke opvraging wordt opnieuw nagegaan of de toegang nog actief is.
2. **Databank**: rijbeveiliging (Row Level Security) op `bedrijf`, `toegang` en `bedrijf_module`. Bedrijfsgegevens worden enkel gelezen binnen een transactie met de beperkte rol `kis_app` en het actieve bedrijf als context. Verwijderen is voor die rol onmogelijk.
3. **Formulieren**: elke wijziging stuurt het bedrijf mee waarvoor het scherm geopend werd. Is het actieve bedrijf intussen gewisseld (bv. in een ander tabblad), dan wordt de wijziging geweigerd.

Automatische tests (`tests/toegang.test.ts`) proberen bewust gegevens van een ander bedrijf te lezen en te wijzigen en verwachten dat dat mislukt.

## Wat ontbreekt nog (bewust)

- Tweestapsverificatie voor admins en consultants (fundamentdocument §4). Voorstel: als kleine aparte stap vóór de eerste echte gebruikers.
- Bescherming tegen veel aanmeldpogingen na elkaar (rate limiting), wachtwoord vergeten en e-mails: nog niet. Nodig vóór online gebruik.
- Account blokkeren voor heel KIS: het veld bestaat en wordt gecontroleerd, maar er is nog geen scherm voor.
- Einddatum voor een toegang (bv. tijdelijke consultant): nog niet.
- Technisch activiteitenlog: stap 2. Wie/wanneer staat nu wel al op toegang, bedrijf en modules.
- Online omgeving (Clever Cloud): de migratie maakt een databankrol `kis_app` aan. Nagaan of dat bij de gekozen PostgreSQL-dienst mag, vóór we online gaan.

## Open vragen

- **[VRAAG]** Wie mag bedrijven aanmaken? Nu enkel een KIS-beheerder. Moeten consultants zelf klantbedrijven kunnen aanmaken (commercieel model)?
- **[VRAAG]** Mag een bedrijfsadmin zelf een consultant toegang geven, of moet dat via KIS? Nu: de bedrijfsadmin mag het.
- **[VRAAG]** Basispakket: klopt logboek, bedrijfsprofiel en bibliotheek als altijd inbegrepen (fundamentdocument §5, vraag 10)?
