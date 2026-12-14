-- KIS stap 6 nazorg (antwoorden van Rob, 14/12/2026):
-- 1. Documentsoorten per bedrijf, met een basislijst van KIS. Vaste code,
--    naam aanpasbaar, nooit verwijderen, enkel uitschakelen. "sjabloon"
--    blijft altijd actief (tabblad Blanco sjablonen).
-- 2. Eigen versielabel per versie (optioneel). Een definitieve versie blijft
--    onveranderlijk (bestaande trigger), dus ook haar label.

/* ---------------- 1. Documentsoorten ---------------- */

ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_code_vorm" CHECK (code ~ '^[a-z0-9_]{1,40}$');
--> statement-breakpoint
ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_naam_lengte" CHECK (length(btrim(naam)) BETWEEN 1 AND 60);
--> statement-breakpoint
ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_sjabloon_actief" CHECK (code <> 'sjabloon' OR actief);
--> statement-breakpoint
CREATE UNIQUE INDEX "document_soort_naam_uniek" ON "document_soort" ("bedrijf_id", lower(naam));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_document_standaardsoorten(b uuid, door text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO document_soort (bedrijf_id, code, naam, volgorde, standaard, aangemaakt_door, gewijzigd_door)
  SELECT b, s.code, s.naam, s.volgorde, true, door, door
  FROM (VALUES ('procedure', 'Procedure', 10), ('instructie', 'Werkinstructie', 20), ('beleidsverklaring', 'Beleidsverklaring', 30),
               ('risicoanalyse', 'Risicoanalyse', 40), ('verslag', 'Verslag', 50), ('rapport', 'Rapport', 60),
               ('attest', 'Attest of keuringsverslag', 70), ('register', 'Register', 80), ('formulier', 'Formulier', 90),
               ('sjabloon', 'Sjabloon (blanco)', 100), ('andere', 'Andere', 110))
       AS s(code, naam, volgorde)
  ON CONFLICT (bedrijf_id, code) DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_document_standaardsoorten(uuid, text) FROM PUBLIC;
--> statement-breakpoint
SELECT kis_document_standaardsoorten(id, aangemaakt_door) FROM bedrijf;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_bedrijf_standaardsoorten() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM kis_document_standaardsoorten(NEW.id, NEW.aangemaakt_door);
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bedrijf_standaardsoorten AFTER INSERT ON "bedrijf"
  FOR EACH ROW EXECUTE FUNCTION kis_bedrijf_standaardsoorten();
--> statement-breakpoint

-- De vaste lijst in de databank vervalt: een document verwijst nu naar een soort van zijn eigen bedrijf.
ALTER TABLE "document" DROP CONSTRAINT "document_soort_geldig";
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_soort_fk"
  FOREIGN KEY ("bedrijf_id", "soort") REFERENCES "document_soort" ("bedrijf_id", "code") ON DELETE RESTRICT;
--> statement-breakpoint

-- Nieuwe of gewijzigde soort: enkel een actieve. Een document dat al een
-- (later uitgeschakelde) soort had, behoudt die.
CREATE OR REPLACE FUNCTION kis_document_soort_controle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.soort IS DISTINCT FROM OLD.soort THEN
    IF NOT EXISTS (SELECT 1 FROM document_soort s WHERE s.bedrijf_id = NEW.bedrijf_id AND s.code = NEW.soort AND s.actief) THEN
      RAISE EXCEPTION 'KIS_SOORT_ONGELDIG: deze soort bestaat niet of is uitgeschakeld.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_soort_controle BEFORE INSERT OR UPDATE OF soort ON "document"
  FOR EACH ROW EXECUTE FUNCTION kis_document_soort_controle();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_document_soort_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.code <> OLD.code OR NEW.standaard <> OLD.standaard
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'De code van een documentsoort kan niet gewijzigd worden. Wijzig de naam of maak een nieuwe soort.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_soort_bewaken BEFORE UPDATE ON "document_soort"
  FOR EACH ROW EXECUTE FUNCTION kis_document_soort_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_document_soort AFTER INSERT OR UPDATE OR DELETE ON "document_soort"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON "document_soort" TO kis_app;
--> statement-breakpoint
ALTER TABLE "document_soort" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY document_soort_alles ON "document_soort" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint

/* ---------------- 2. Versielabel ---------------- */

ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_label" CHECK (
  versielabel IS NULL OR length(btrim(versielabel)) BETWEEN 1 AND 30);
