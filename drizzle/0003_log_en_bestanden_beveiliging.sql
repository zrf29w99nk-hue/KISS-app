-- KIS stap 2: technisch activiteitenlog en regels voor bestanden.
--
-- 1. Activiteitenlog: databanktriggers schrijven elke wijziging aan de
--    bedrijfstabellen weg, met wie (kis.gebruiker_id uit de context), wanneer
--    en welke velden van wat naar wat. Omdat de databank dit zelf doet, kan
--    een vergeten regel in de app geen wijziging buiten het log houden.
--    Het log is onveranderlijk: niemand kan rijen wijzigen of verwijderen.
-- 2. Bestanden: rijbeveiliging per bedrijf, onveranderlijke inhoud, en geen
--    verwijdering zolang een te bewaren onderdeel het bestand gebruikt.

/* ---------------- Activiteitenlog ---------------- */

-- Generieke logfunctie. Argumenten van de trigger = kolommen die NIET gelogd
-- worden (geheimen, of velden die het log zelf al bijhoudt zoals gewijzigd_op).
CREATE OR REPLACE FUNCTION kis_log_wijziging() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  volledig jsonb;
  oud jsonb;
  nieuw jsonb;
  verschil jsonb := '{}'::jsonb;
  k text;
  bedrijf uuid;
  handeling text;
BEGIN
  IF TG_OP = 'INSERT' THEN handeling := 'toegevoegd';
  ELSIF TG_OP = 'UPDATE' THEN handeling := 'gewijzigd';
  ELSE handeling := 'verwijderd';
  END IF;

  IF TG_OP <> 'INSERT' THEN oud := to_jsonb(OLD) - TG_ARGV; END IF;
  IF TG_OP <> 'DELETE' THEN nieuw := to_jsonb(NEW) - TG_ARGV; END IF;
  volledig := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;

  FOR k IN SELECT jsonb_object_keys(coalesce(nieuw, oud)) LOOP
    IF (oud -> k) IS DISTINCT FROM (nieuw -> k) THEN
      verschil := verschil || jsonb_build_object(k, jsonb_build_object('oud', oud -> k, 'nieuw', nieuw -> k));
    END IF;
  END LOOP;

  -- Enkel niet-gelogde velden gewijzigd (bv. alleen updated_at): niets te melden.
  IF TG_OP = 'UPDATE' AND verschil = '{}'::jsonb THEN RETURN NULL; END IF;

  bedrijf := CASE WHEN TG_TABLE_NAME = 'bedrijf' THEN (volledig ->> 'id')::uuid
                  ELSE nullif(volledig ->> 'bedrijf_id', '')::uuid END;

  INSERT INTO activiteit_log (bedrijf_id, gebruiker_id, tabel, object_id, handeling, wijzigingen)
  VALUES (bedrijf, kis_ctx_gebruiker(), TG_TABLE_NAME,
          coalesce(volledig ->> 'id', volledig ->> 'module_slug'), handeling, verschil);
  RETURN NULL;
END
$$;
--> statement-breakpoint

-- Wachtwoorden: enkel het feit loggen, nooit de (versleutelde) waarde.
-- Een wachtwoordwijziging gebeurt door de persoon zelf (aangemeld); zonder
-- context noteren we daarom die persoon als uitvoerder.
CREATE OR REPLACE FUNCTION kis_log_wachtwoord() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.password IS DISTINCT FROM OLD.password THEN
    INSERT INTO activiteit_log (bedrijf_id, gebruiker_id, tabel, object_id, handeling, wijzigingen)
    VALUES (NULL, coalesce(kis_ctx_gebruiker(), NEW.user_id), 'auth_user', NEW.user_id, 'wachtwoord_gewijzigd', '{}'::jsonb);
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_log_onveranderlijk() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Het activiteitenlog kan niet gewijzigd of verwijderd worden.';
END
$$;
--> statement-breakpoint
CREATE TRIGGER activiteit_log_onveranderlijk BEFORE UPDATE OR DELETE ON "activiteit_log"
  FOR EACH ROW EXECUTE FUNCTION kis_log_onveranderlijk();
--> statement-breakpoint

CREATE TRIGGER log_bedrijf AFTER INSERT OR UPDATE OR DELETE ON "bedrijf"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint
CREATE TRIGGER log_toegang AFTER INSERT OR UPDATE OR DELETE ON "toegang"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('toegekend_door', 'ingetrokken_door');
--> statement-breakpoint
CREATE TRIGGER log_bedrijf_module AFTER INSERT OR UPDATE OR DELETE ON "bedrijf_module"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint
CREATE TRIGGER log_bestand AFTER INSERT OR UPDATE OR DELETE ON "bestand"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('opslag_sleutel', 'opgeladen_door', 'verwijderd_door');
--> statement-breakpoint
CREATE TRIGGER log_bestand_gebruik AFTER INSERT OR UPDATE OR DELETE ON "bestand_gebruik"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('toegevoegd_door', 'beeindigd_door');
--> statement-breakpoint
-- Accounts: gelogd zonder bedrijf (enkel zichtbaar voor KIS-beheer).
CREATE TRIGGER log_auth_user AFTER INSERT OR UPDATE OR DELETE ON "auth_user"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('created_at', 'updated_at', 'image', 'email_verified');
--> statement-breakpoint
CREATE TRIGGER log_auth_wachtwoord AFTER UPDATE OF "password" ON "auth_account"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wachtwoord();
--> statement-breakpoint

-- De app mag het log enkel lezen (en dan nog enkel binnen het actieve bedrijf).
GRANT SELECT ON "activiteit_log" TO kis_app;
--> statement-breakpoint
ALTER TABLE "activiteit_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY activiteit_log_lezen ON "activiteit_log" FOR SELECT TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf() OR (kis_ctx_platform() AND bedrijf_id IS NULL));
--> statement-breakpoint

/* ---------------- Bestanden ---------------- */

ALTER TABLE "bestand" ADD CONSTRAINT "bestand_verwijdering_volledig"
  CHECK ((verwijderd_op IS NULL) = (verwijderd_door IS NULL));
--> statement-breakpoint
ALTER TABLE "bestand" ADD CONSTRAINT "bestand_grootte_positief" CHECK (grootte >= 0);
--> statement-breakpoint
ALTER TABLE "bestand_gebruik" ADD CONSTRAINT "bestand_gebruik_beeindiging_volledig"
  CHECK ((beeindigd_op IS NULL) = (beeindigd_door IS NULL));
--> statement-breakpoint

-- Een bestand is "in gebruik" zolang een actief, te bewaren gebruik bestaat.
-- SECURITY DEFINER zodat de controle alle gebruiken ziet, los van rijbeveiliging.
CREATE OR REPLACE FUNCTION kis_bestand_in_gebruik(b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM bestand_gebruik g
                 WHERE g.bestand_id = b AND g.beeindigd_op IS NULL AND g.te_bewaren)
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_bestand_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.opslag_sleutel <> OLD.opslag_sleutel
     OR NEW.sha256 <> OLD.sha256 OR NEW.grootte <> OLD.grootte OR NEW.mime_type <> OLD.mime_type
     OR NEW.opgeladen_op <> OLD.opgeladen_op OR NEW.opgeladen_door <> OLD.opgeladen_door THEN
    RAISE EXCEPTION 'De inhoud van een bestand kan niet gewijzigd worden. Laad een nieuw bestand op.';
  END IF;
  IF OLD.fysiek_verwijderd_op IS NOT NULL AND NEW.fysiek_verwijderd_op IS DISTINCT FROM OLD.fysiek_verwijderd_op THEN
    RAISE EXCEPTION 'Een fysiek verwijderd bestand kan niet hersteld worden.';
  END IF;
  IF (NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL)
     OR (NEW.fysiek_verwijderd_op IS NOT NULL AND OLD.fysiek_verwijderd_op IS NULL) THEN
    IF kis_bestand_in_gebruik(OLD.id) THEN
      RAISE EXCEPTION 'KIS_BESTAND_IN_GEBRUIK: dit bestand wordt nog gebruikt en kan niet verwijderd worden.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bestand_bewaken BEFORE UPDATE ON "bestand"
  FOR EACH ROW EXECUTE FUNCTION kis_bestand_bewaken();
--> statement-breakpoint

-- Nieuw gebruik enkel voor een bestaand, niet-verwijderd bestand. De
-- vergrendeling voorkomt dat gelijktijdig verwijderen en koppelen allebei lukken.
CREATE OR REPLACE FUNCTION kis_bestand_gebruik_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b record;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.bestand_id <> OLD.bestand_id OR NEW.bedrijf_id <> OLD.bedrijf_id
     OR NEW.eigenaar_type <> OLD.eigenaar_type OR NEW.eigenaar_id <> OLD.eigenaar_id
     OR NEW.sinds <> OLD.sinds OR NEW.toegevoegd_door <> OLD.toegevoegd_door
     OR (OLD.beeindigd_op IS NOT NULL AND NEW.beeindigd_op IS DISTINCT FROM OLD.beeindigd_op)) THEN
    RAISE EXCEPTION 'Een bestandsgebruik kan enkel beëindigd worden, niet gewijzigd.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT verwijderd_op, fysiek_verwijderd_op INTO b FROM bestand WHERE id = NEW.bestand_id FOR UPDATE;
    IF b.verwijderd_op IS NOT NULL OR b.fysiek_verwijderd_op IS NOT NULL THEN
      RAISE EXCEPTION 'KIS_BESTAND_VERWIJDERD: dit bestand is verwijderd en kan niet meer gekoppeld worden.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bestand_gebruik_bewaken BEFORE INSERT OR UPDATE ON "bestand_gebruik"
  FOR EACH ROW EXECUTE FUNCTION kis_bestand_gebruik_bewaken();
--> statement-breakpoint

-- Ook het bewaken van bestand moet bij gelijktijdigheid de rij vergrendelen:
-- een UPDATE op bestand doet dat vanzelf (rijvergrendeling), en het gebruik
-- wacht daar via FOR UPDATE hierboven op.

GRANT SELECT, INSERT, UPDATE ON "bestand", "bestand_gebruik" TO kis_app;
--> statement-breakpoint
ALTER TABLE "bestand" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bestand_gebruik" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY bestand_alles ON "bestand" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY bestand_gebruik_alles ON "bestand_gebruik" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
