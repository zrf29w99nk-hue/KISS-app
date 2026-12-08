-- KIS stap 1: rijbeveiliging (Row Level Security) als tweede verdedigingslinie.
--
-- De app werkt met bedrijfsgegevens altijd binnen een transactie die
--   1) de rol kis_app aanneemt (SET LOCAL ROLE), en
--   2) de context zet: kis.gebruiker_id, kis.bedrijf_id en eventueel kis.platform.
-- Voor kis_app gelden de regels hieronder. Ook bij een programmeerfout in de
-- app geeft de databank dan enkel rijen van het actieve bedrijf terug.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kis_app') THEN
    CREATE ROLE kis_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT kis_app TO CURRENT_USER;
--> statement-breakpoint
ALTER TABLE "toegang" ADD CONSTRAINT "toegang_rol_geldig"
  CHECK (rol IN ('bedrijfsadmin', 'consultant', 'preventiemedewerker', 'gebruiker'));
--> statement-breakpoint
ALTER TABLE "toegang" ADD CONSTRAINT "toegang_intrekking_volledig"
  CHECK ((ingetrokken_op IS NULL) = (ingetrokken_door IS NULL));
--> statement-breakpoint

-- Contextfuncties. Een lege of ontbrekende instelling betekent: geen context.
CREATE OR REPLACE FUNCTION kis_ctx_bedrijf() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('kis.bedrijf_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kis_ctx_gebruiker() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('kis.gebruiker_id', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kis_ctx_platform() RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT coalesce(current_setting('kis.platform', true), '') = 'aan' $$;
--> statement-breakpoint

-- Rechten van kis_app: lezen, toevoegen en wijzigen. Nooit verwijderen.
GRANT USAGE ON SCHEMA public TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "bedrijf", "toegang", "bedrijf_module" TO kis_app;
--> statement-breakpoint
GRANT SELECT ("id", "name", "email", "kis_beheerder", "geblokkeerd") ON "auth_user" TO kis_app;
--> statement-breakpoint

ALTER TABLE "bedrijf" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "toegang" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bedrijf_module" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

-- Toegang: je ziet de toegangen van het actieve bedrijf, en je eigen toegangen
-- (nodig voor de bedrijfskeuze). Wijzigen enkel binnen het actieve bedrijf.
CREATE POLICY toegang_lezen ON "toegang" FOR SELECT TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf() OR gebruiker_id = kis_ctx_gebruiker() OR kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY toegang_toevoegen ON "toegang" FOR INSERT TO kis_app
  WITH CHECK (bedrijf_id = kis_ctx_bedrijf() OR kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY toegang_wijzigen ON "toegang" FOR UPDATE TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf() OR kis_ctx_platform())
  WITH CHECK (bedrijf_id = kis_ctx_bedrijf() OR kis_ctx_platform());
--> statement-breakpoint

-- Bedrijf: zichtbaar als actief bedrijf of als je er actieve toegang toe hebt.
CREATE POLICY bedrijf_lezen ON "bedrijf" FOR SELECT TO kis_app
  USING (
    id = kis_ctx_bedrijf()
    OR kis_ctx_platform()
    OR EXISTS (SELECT 1 FROM "toegang" t
               WHERE t.bedrijf_id = "bedrijf".id
                 AND t.gebruiker_id = kis_ctx_gebruiker()
                 AND t.ingetrokken_op IS NULL)
  );
--> statement-breakpoint
CREATE POLICY bedrijf_toevoegen ON "bedrijf" FOR INSERT TO kis_app
  WITH CHECK (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY bedrijf_wijzigen ON "bedrijf" FOR UPDATE TO kis_app
  USING (id = kis_ctx_bedrijf() OR kis_ctx_platform())
  WITH CHECK (id = kis_ctx_bedrijf() OR kis_ctx_platform());
--> statement-breakpoint

-- Modules: strikt per actief bedrijf.
CREATE POLICY bedrijf_module_alles ON "bedrijf_module" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf() OR kis_ctx_platform())
  WITH CHECK (bedrijf_id = kis_ctx_bedrijf() OR kis_ctx_platform());
