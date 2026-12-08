# KIS – Keep It Safe

Webapplicatie voor het organiseren en opvolgen van het preventiebeleid van Belgische bedrijven.

**Status: stap 0, technisch skelet.** Er is nog geen bruikbare functionaliteit en er mogen geen echte gegevens worden ingevoerd.

Ontwerpkeuzes en bouwvolgorde: zie `03_Functioneel_ontwerp/KIS_Fundament_en_bouwvolgorde_2026-12-08_v0.1.md` in de projectmap.

## Technische basis

- TypeScript, Next.js (App Router), React
- PostgreSQL via Drizzle ORM, met genummerde migraties in `drizzle/`
- Vitest voor automatische tests; GitHub Actions voert bij elke wijziging lint, typecontrole, tests en build uit

## Structuur

| Map | Inhoud |
|---|---|
| `src/modules/registry.ts` | Centrale lijst van hoofdstukken (fase, status, basismodule) |
| `src/app/` | Schermen en serverroutes |
| `src/db/` | Databankverbinding en -structuur |
| `tests/` | Automatische tests |

## Lokaal starten (voor ontwikkelaars)

```bash
npm install
cp .env.example .env.local   # vul DATABASE_URL in
npm run dev                  # http://localhost:3000
```

Controles: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
Technische gezondheidscontrole: `/api/gezondheid`.
