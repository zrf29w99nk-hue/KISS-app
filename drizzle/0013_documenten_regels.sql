-- KIS stap 6: regels voor documenten en documentversies (basis bibliotheek).
--
-- 1. Document: nummer (DOC-jaar-volgnr) en herkomst zet de databank en ze zijn
--    onveranderlijk; vaste lijsten voor soort en hoofdstuk; een vervallen
--    document is alleen-lezen tot het opnieuw in gebruik genomen wordt.
-- 2. Versie: versienummer zet de databank; een nieuwe versie begint altijd als
--    concept; enkel concept → definitief of concept → geschrapt; een
--    definitieve of geschrapte versie verandert nooit meer.
-- 3. Het bestand van een versie blijft vastgehouden (bestand_gebruik) zolang
--    de versie niet geschrapt is. Schrappen beëindigt dat gebruik automatisch.
-- 4. Rijbeveiliging per bedrijf, geen verwijderrecht, activiteitenlog.

/* ---------------- 1. Document ---------------- */

ALTER TABLE "document" ADD CONSTRAINT "document_lengtes" CHECK (
  length(btrim(titel)) BETWEEN 1 AND 200
  AND (omschrijving IS NULL OR length(omschrijving) <= 4000)
  AND (vervallen_reden IS NULL OR length(vervallen_reden) <= 500));
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_soort_geldig" CHECK (soort IN (
  'procedure', 'instructie', 'beleidsverklaring', 'risicoanalyse', 'verslag', 'rapport', 'attest', 'register',
  'formulier', 'sjabloon', 'andere'));
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_hoofdstuk_geldig" CHECK (hoofdstuk IN ('bibliotheek', 'bedrijfsprofiel'));
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_verval_volledig" CHECK (
  (vervallen_op IS NULL) = (vervallen_door IS NULL) AND (vervallen_op IS NOT NULL OR vervallen_reden IS NULL));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_document_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
    NEW.jaar := extract(year FROM NEW.aangemaakt_op AT TIME ZONE 'Europe/Brussels')::integer;
    NEW.volgnummer := kis_volgnummer(NEW.bedrijf_id, 'document', NEW.jaar);
    IF NEW.vervallen_op IS NOT NULL THEN
      RAISE EXCEPTION 'Een nieuw document kan niet meteen vervallen zijn.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.jaar <> OLD.jaar OR NEW.volgnummer <> OLD.volgnummer
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'Nummer en herkomst van een document kunnen niet gewijzigd worden.';
  END IF;
  -- Vervallen document: alleen-lezen. Enkel opnieuw in gebruik nemen kan.
  IF OLD.vervallen_op IS NOT NULL AND NEW.vervallen_op IS NOT NULL THEN
    RAISE EXCEPTION 'KIS_DOCUMENT_VERVALLEN: dit document is vervallen. Neem het eerst opnieuw in gebruik.';
  END IF;
  -- Laten vervallen kan niet met een openstaand concept (niets verdwijnt ongemerkt).
  IF NEW.vervallen_op IS NOT NULL AND OLD.vervallen_op IS NULL THEN
    IF EXISTS (SELECT 1 FROM document_versie WHERE document_id = NEW.id AND status = 'concept') THEN
      RAISE EXCEPTION 'KIS_DOCUMENT_CONCEPT: er is nog een conceptversie. Maak die definitief of schrap ze eerst.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_bewaken BEFORE INSERT OR UPDATE ON "document"
  FOR EACH ROW EXECUTE FUNCTION kis_document_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_document AFTER INSERT OR UPDATE OR DELETE ON "document"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door', 'vervallen_door');
--> statement-breakpoint

/* ---------------- 2. Documentversie ---------------- */

ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_status_geldig" CHECK (status IN ('concept', 'definitief', 'geschrapt'));
--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_staat_volledig" CHECK (
  ((status = 'definitief') = (definitief_op IS NOT NULL))
  AND ((definitief_op IS NULL) = (definitief_door IS NULL))
  AND ((status = 'definitief') = (titel_vastgesteld IS NOT NULL))
  AND ((status = 'geschrapt') = (geschrapt_op IS NOT NULL))
  AND ((geschrapt_op IS NULL) = (geschrapt_door IS NULL)));
--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_wijziging_lengte" CHECK (wijziging IS NULL OR length(wijziging) <= 2000);
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_document_versie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Vergrendelt het document: gelijktijdige nieuwe versies krijgen elk een eigen nummer.
    SELECT id, vervallen_op INTO d FROM document WHERE id = NEW.document_id AND bedrijf_id = NEW.bedrijf_id FOR UPDATE;
    IF d.vervallen_op IS NOT NULL THEN
      RAISE EXCEPTION 'KIS_DOCUMENT_VERVALLEN: dit document is vervallen. Neem het eerst opnieuw in gebruik.';
    END IF;
    IF NEW.status <> 'concept' OR NEW.definitief_op IS NOT NULL OR NEW.geschrapt_op IS NOT NULL OR NEW.titel_vastgesteld IS NOT NULL THEN
      RAISE EXCEPTION 'Een nieuwe versie begint altijd als concept.';
    END IF;
    IF EXISTS (SELECT 1 FROM bestand WHERE id = NEW.bestand_id AND (verwijderd_op IS NOT NULL OR fysiek_verwijderd_op IS NOT NULL)) THEN
      RAISE EXCEPTION 'KIS_BESTAND_VERWIJDERD: dit bestand is verwijderd en kan niet meer gekoppeld worden.';
    END IF;
    NEW.aangemaakt_op := now();
    NEW.versienummer := coalesce((SELECT max(versienummer) FROM document_versie WHERE document_id = NEW.document_id), 0) + 1;
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.document_id <> OLD.document_id
     OR NEW.versienummer <> OLD.versienummer OR NEW.bestand_id <> OLD.bestand_id
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'Nummer, inhoud en herkomst van een versie kunnen niet gewijzigd worden. Laad een nieuwe versie op.';
  END IF;
  IF OLD.status <> 'concept' THEN
    RAISE EXCEPTION 'KIS_VERSIE_VASTGESTELD: een definitieve of geschrapte versie kan niet meer gewijzigd worden.';
  END IF;

  IF NEW.status = 'definitief' THEN
    SELECT titel, vervallen_op INTO d FROM document WHERE id = NEW.document_id;
    IF d.vervallen_op IS NOT NULL THEN
      RAISE EXCEPTION 'KIS_DOCUMENT_VERVALLEN: dit document is vervallen. Neem het eerst opnieuw in gebruik.';
    END IF;
    NEW.definitief_op := now();
    NEW.titel_vastgesteld := d.titel;
  ELSIF NEW.status = 'geschrapt' THEN
    NEW.geschrapt_op := now();
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_versie_bewaken BEFORE INSERT OR UPDATE ON "document_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_document_versie_bewaken();
--> statement-breakpoint

-- Geschrapt concept: het bestand wordt niet meer vastgehouden (het kan dan
-- weer verwijderd worden door wie het opgeladen heeft).
CREATE OR REPLACE FUNCTION kis_document_versie_geschrapt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'geschrapt' AND OLD.status <> 'geschrapt' THEN
    UPDATE bestand_gebruik SET beeindigd_op = now(), beeindigd_door = NEW.geschrapt_door
    WHERE eigenaar_type = 'document_versie' AND eigenaar_id = NEW.id::text AND beeindigd_op IS NULL;
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_versie_geschrapt AFTER UPDATE OF status ON "document_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_document_versie_geschrapt();
--> statement-breakpoint

-- Het bestand van een concept of definitieve versie kan niet losgekoppeld worden.
CREATE OR REPLACE FUNCTION kis_bestand_gebruik_documentversie() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.eigenaar_type = 'document_versie' AND NEW.beeindigd_op IS NOT NULL AND OLD.beeindigd_op IS NULL THEN
    IF EXISTS (SELECT 1 FROM document_versie WHERE id::text = NEW.eigenaar_id AND status <> 'geschrapt') THEN
      RAISE EXCEPTION 'KIS_VERSIE_VASTGESTELD: het bestand van een documentversie kan niet losgekoppeld worden.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bestand_gebruik_documentversie BEFORE UPDATE ON "bestand_gebruik"
  FOR EACH ROW EXECUTE FUNCTION kis_bestand_gebruik_documentversie();
--> statement-breakpoint

CREATE TRIGGER log_document_versie AFTER INSERT OR UPDATE OR DELETE ON "document_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_door', 'definitief_door', 'geschrapt_door');
--> statement-breakpoint

/* ---------------- Rijbeveiliging en rechten ---------------- */

GRANT SELECT, INSERT, UPDATE ON "document", "document_versie" TO kis_app;
--> statement-breakpoint
ALTER TABLE "document" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "document_versie" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY document_alles ON "document" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY document_versie_alles ON "document_versie" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
