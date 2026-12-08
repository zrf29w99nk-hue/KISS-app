-- KIS stap 3: regels voor het logboek.
--
-- 1. Inhoudsregels in de databank zelf: titel verplicht (niet leeg), vaste
--    lijsten voor status en bronkanaal, redelijke maximumlengtes.
-- 2. Nummer en registratietijdstip zet de databank bij het invoeren en ze
--    kunnen nadien niet meer wijzigen (herkomstvermelding voor dossiers).
-- 3. Rijbeveiliging per bedrijf, geen verwijderrecht, en activiteitenlog.

ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_titel_verplicht"
  CHECK (length(btrim(titel)) > 0 AND length(titel) <= 200);
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_tekst_lengte"
  CHECK (tekst IS NULL OR length(tekst) <= 20000);
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_categorie_lengte"
  CHECK (categorie IS NULL OR length(categorie) BETWEEN 1 AND 40);
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_status_geldig"
  CHECK (status IN ('nieuw', 'in_verwerking', 'verwerkt'));
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_bronkanaal_geldig"
  CHECK (bronkanaal IN ('web', 'app', 'spraak', 'import'));
--> statement-breakpoint

-- Volgende vrije nummer voor (bedrijf, soort, jaar). De rijvergrendeling van
-- de upsert zorgt dat gelijktijdige invoer nooit hetzelfde nummer krijgt.
CREATE OR REPLACE FUNCTION kis_volgnummer(b uuid, s text, j integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO nummer_teller AS t (bedrijf_id, soort, jaar, laatste) VALUES (b, s, j, 1)
  ON CONFLICT (bedrijf_id, soort, jaar) DO UPDATE SET laatste = t.laatste + 1
  RETURNING laatste
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_volgnummer(uuid, text, integer) FROM PUBLIC;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_logboekitem_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
    NEW.laatste_activiteit_op := NEW.aangemaakt_op;
    NEW.jaar := extract(year FROM NEW.aangemaakt_op AT TIME ZONE 'Europe/Brussels')::integer;
    NEW.volgnummer := kis_volgnummer(NEW.bedrijf_id, 'logboekitem', NEW.jaar);
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.jaar <> OLD.jaar
     OR NEW.volgnummer <> OLD.volgnummer OR NEW.aangemaakt_op <> OLD.aangemaakt_op
     OR NEW.aangemaakt_door <> OLD.aangemaakt_door OR NEW.bronkanaal <> OLD.bronkanaal THEN
    RAISE EXCEPTION 'Nummer, registratie en auteur van een logboekitem kunnen niet gewijzigd worden.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER logboekitem_bewaken BEFORE INSERT OR UPDATE ON "logboekitem"
  FOR EACH ROW EXECUTE FUNCTION kis_logboekitem_bewaken();
--> statement-breakpoint

CREATE TRIGGER log_logboekitem AFTER INSERT OR UPDATE OR DELETE ON "logboekitem"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door', 'laatste_activiteit_op');
--> statement-breakpoint

-- De app mag lezen, invoeren en wijzigen, nooit verwijderen. De teller is
-- enkel via kis_volgnummer bereikbaar.
GRANT SELECT, INSERT, UPDATE ON "logboekitem" TO kis_app;
--> statement-breakpoint
ALTER TABLE "logboekitem" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "nummer_teller" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY logboekitem_alles ON "logboekitem" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
