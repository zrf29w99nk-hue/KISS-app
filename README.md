# KIS – Keep It Safe

Webapplicatie voor het organiseren en opvolgen van het preventiebeleid van Belgische bedrijven.

**Status: stap 1, bedrijven, accounts en toegang.** Aanmelden, bedrijfskeuze, gebruikers en toegang per bedrijf en modules per bedrijf werken. De hoofdstukken zelf zijn nog niet gebouwd. Enkel testgegevens invoeren.

Werking en keuzes van stap 1: zie `docs/stap-1-bedrijven-en-toegang.md`.

Ontwerpkeuzes en bouwvolgorde: zie `03_Functioneel_ontwerp/KIS_Fundament_en_bouwvolgorde_2026-12-08_v0.1.md` in de projectmap.

## Technische basis

- TypeScript, Next.js (App Router), React
- PostgreSQL via Drizzle ORM, met genummerde migraties in `drizzle/`
- Vitest voor automatische tests; GitHub Actions voert bij elke wijziging lint, typecontrole, tests en build uit

## Structuur

| Map | Inhoud |
|---|---|
| `src/modules/registry.ts` | Centrale lijst van hoofdstukken (fase, status, basismodule) |
| `src/kern/` | Gedeelde kern: inloggen (`auth.ts`), rollen en rechten (`rechten.ts`), toegangslaag (`toegang.ts`), sessie en actief bedrijf (`sessie.ts`) |
| `drizzle/` | Genummerde databankmigraties, inclusief rijbeveiliging |
| `scripts/` | Migraties uitvoeren en een KIS-beheerder aanmaken |
| `src/app/` | Schermen en serverroutes |
| `src/db/` | Databankverbinding en -structuur |
| `tests/` | Automatische tests |

## Lokaal starten (voor ontwikkelaars)

```bash
npm install
cp .env.example .env.local   # vul DATABASE_URL en BETTER_AUTH_SECRET in
npm run db:migrate           # databank bijwerken
npm run kis:beheerder -- jij@voorbeeld.be "Jouw Naam"   # eerste KIS-beheerder (toont tijdelijk wachtwoord)
npm run dev                  # http://localhost:3000
```

Controles: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
De databanktests draaien enkel met `TEST_DATABASE_URL` naar een aparte, wegwerpbare testdatabank (ze maken die leeg). Zet die nooit op je werkdatabank.
Technische gezondheidscontrole: `/api/gezondheid`.
