-- KIS stap 4: verwerking, archief, koppelingen en inhoudelijke historiek van het logboek.
--
-- 1. Inhoudelijke historiek (logboek_gebeurtenis) wordt uitsluitend door
--    databanktriggers geschreven. De app kan ze lezen, nooit schrijven of
--    wissen. De jaarcijfers steunen op deze historiek, niet op de huidige
--    toestand, zodat archiveren de achterstand niet kan laten verdwijnen.
-- 2. Archief staat los van de verwerkingsstatus. Een gearchiveerd of
--    verwijderd item kan niet inhoudelijk wijzigen (eerst herstellen).
-- 3. Gewone verwijdering = markering. De databank weigert ze zolang het item
--    gekoppeld is. Fysiek verwijderen blijft voor de app onmogelijk.
-- 4. Koppelingen: één algemene tabel. Een nieuwe koppeling telt als
--    activiteit en haalt een gearchiveerd item terug uit het archief.

/* ---------------- Regels op het logboekitem ---------------- */

ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_verwijder_reden_lengte"
  CHECK (verwijder_reden IS NULL OR length(verwijder_reden) <= 1000);
--> statement-breakpoint
-- Activiteit kan niet vóór de registratie liggen (anders klopt de volgorde in de historiek niet).
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_activiteit_na_registratie"
  CHECK (laatste_activiteit_op >= aangemaakt_op);
--> statement-breakpoint
ALTER TABLE "logboek_instelling" ADD CONSTRAINT "logboek_instelling_archieftermijn"
  CHECK (archief_na_dagen BETWEEN 30 AND 3650);
--> statement-breakpoint
ALTER TABLE "logboek_gebeurtenis" ADD CONSTRAINT "logboek_gebeurtenis_soort_geldig"
  CHECK (soort IN ('aangemaakt', 'aangevuld', 'bijlage_toegevoegd', 'bijlage_losgekoppeld', 'status_gewijzigd',
                   'gearchiveerd', 'hersteld', 'gekoppeld', 'ontkoppeld', 'verwijderd', 'verwijdering_ongedaan'));
--> statement-breakpoint
ALTER TABLE "koppeling" ADD CONSTRAINT "koppeling_ontkoppeling_volledig"
  CHECK ((ontkoppeld_op IS NULL) = (ontkoppeld_door IS NULL));
--> statement-breakpoint
ALTER TABLE "koppeling" ADD CONSTRAINT "koppeling_niet_naar_zichzelf"
  CHECK (NOT (bron_type = doel_type AND bron_id = doel_id));
--> statement-breakpoint

-- Actieve koppeling van of naar een logboekitem? (los van rijbeveiliging)
CREATE OR REPLACE FUNCTION kis_logboekitem_gekoppeld(i uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM koppeling k WHERE k.ontkoppeld_op IS NULL AND (
    (k.bron_type = 'logboekitem' AND k.bron_id = i::text) OR (k.doel_type = 'logboekitem' AND k.doel_id = i::text)))
$$;
--> statement-breakpoint

-- Vervangt de functie uit stap 3: dezelfde regels, plus archief en verwijdering.
CREATE OR REPLACE FUNCTION kis_logboekitem_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
    NEW.laatste_activiteit_op := NEW.aangemaakt_op;
    NEW.jaar := extract(year FROM NEW.aangemaakt_op AT TIME ZONE 'Europe/Brussels')::integer;
    NEW.volgnummer := kis_volgnummer(NEW.bedrijf_id, 'logboekitem', NEW.jaar);
    NEW.status := 'nieuw';
    NEW.gearchiveerd_op := NULL; NEW.gearchiveerd_door := NULL; NEW.archief_automatisch := false;
    NEW.verwijderd_op := NULL; NEW.verwijderd_door := NULL; NEW.verwijder_reden := NULL;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.jaar <> OLD.jaar
     OR NEW.volgnummer <> OLD.volgnummer OR NEW.aangemaakt_op <> OLD.aangemaakt_op
     OR NEW.aangemaakt_door <> OLD.aangemaakt_door OR NEW.bronkanaal <> OLD.bronkanaal THEN
    RAISE EXCEPTION 'Nummer, registratie en auteur van een logboekitem kunnen niet gewijzigd worden.';
  END IF;

  -- Verwijderd: niets meer wijzigen, behalve de verwijdering ongedaan maken.
  IF OLD.verwijderd_op IS NOT NULL AND NEW.verwijderd_op IS NOT NULL
     AND (NEW.titel IS DISTINCT FROM OLD.titel OR NEW.tekst IS DISTINCT FROM OLD.tekst
       OR NEW.categorie IS DISTINCT FROM OLD.categorie OR NEW.vertrouwelijk <> OLD.vertrouwelijk
       OR NEW.status <> OLD.status OR NEW.gearchiveerd_op IS DISTINCT FROM OLD.gearchiveerd_op) THEN
    RAISE EXCEPTION 'KIS_LOGBOEK_VERWIJDERD: dit logboekitem is verwijderd.';
  END IF;
  -- Gearchiveerd: inhoud en status liggen vast tot het item hersteld wordt.
  IF OLD.gearchiveerd_op IS NOT NULL AND NEW.gearchiveerd_op IS NOT NULL
     AND (NEW.titel IS DISTINCT FROM OLD.titel OR NEW.tekst IS DISTINCT FROM OLD.tekst
       OR NEW.categorie IS DISTINCT FROM OLD.categorie OR NEW.vertrouwelijk <> OLD.vertrouwelijk
       OR NEW.status <> OLD.status) THEN
    RAISE EXCEPTION 'KIS_LOGBOEK_GEARCHIVEERD: dit logboekitem is gearchiveerd. Herstel het eerst.';
  END IF;

  -- Archiveren: tijdstip en uitvoerder zet de databank. Bij automatische
  -- archivering is er geen uitvoerder en geldt het opgegeven tijdstip (het
  -- moment waarop de termijn verstreek), nooit in de toekomst.
  IF NEW.gearchiveerd_op IS NOT NULL AND OLD.gearchiveerd_op IS NULL THEN
    IF NEW.archief_automatisch THEN
      NEW.gearchiveerd_op := least(NEW.gearchiveerd_op, now());
      NEW.gearchiveerd_door := NULL;
    ELSE
      NEW.gearchiveerd_op := now();
      NEW.gearchiveerd_door := kis_ctx_gebruiker();
    END IF;
  ELSIF NEW.gearchiveerd_op IS NULL AND OLD.gearchiveerd_op IS NOT NULL THEN
    -- Herstellen start een nieuwe activiteitsperiode.
    NEW.gearchiveerd_door := NULL;
    NEW.archief_automatisch := false;
    NEW.laatste_activiteit_op := now();
  ELSIF NEW.gearchiveerd_op IS DISTINCT FROM OLD.gearchiveerd_op OR NEW.gearchiveerd_door IS DISTINCT FROM OLD.gearchiveerd_door
     OR NEW.archief_automatisch <> OLD.archief_automatisch THEN
    RAISE EXCEPTION 'Archiefgegevens kunnen niet rechtstreeks gewijzigd worden.';
  END IF;

  -- Verwijderen: enkel als markering en nooit zolang het item gekoppeld is.
  IF NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL THEN
    IF kis_logboekitem_gekoppeld(OLD.id) THEN
      RAISE EXCEPTION 'KIS_LOGBOEK_GEKOPPELD: dit logboekitem is gekoppeld en kan niet verwijderd worden.';
    END IF;
    NEW.verwijderd_op := now();
    NEW.verwijderd_door := kis_ctx_gebruiker();
  ELSIF NEW.verwijderd_op IS NULL AND OLD.verwijderd_op IS NOT NULL THEN
    NEW.verwijderd_door := NULL;
    NEW.verwijder_reden := NULL;
  ELSIF NEW.verwijderd_op IS DISTINCT FROM OLD.verwijderd_op OR NEW.verwijderd_door IS DISTINCT FROM OLD.verwijderd_door
     OR NEW.verwijder_reden IS DISTINCT FROM OLD.verwijder_reden THEN
    RAISE EXCEPTION 'Verwijdergegevens kunnen niet rechtstreeks gewijzigd worden.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

/* ---------------- Inhoudelijke historiek ---------------- */

-- Toelichting bij een statuswijziging geeft de app mee via de
-- transactie-instelling kis.toelichting (enkel geldig binnen die transactie).
CREATE OR REPLACE FUNCTION kis_ctx_toelichting() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(left(current_setting('kis.toelichting', true), 1000), '') $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_logboek_gebeurtenis_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  velden text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, tijdstip, door, status_voor, status_na)
    VALUES (NEW.bedrijf_id, NEW.id, 'aangemaakt', NEW.aangemaakt_op, NEW.aangemaakt_door, NEW.status, NEW.status);
    RETURN NULL;
  END IF;

  -- Volgorde binnen één wijziging: herstel en ongedaan maken eerst, dan inhoud
  -- en status, archiveren en verwijderen als laatste.
  IF NEW.gearchiveerd_op IS NULL AND OLD.gearchiveerd_op IS NOT NULL THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, toelichting)
    VALUES (NEW.bedrijf_id, NEW.id, 'hersteld', kis_ctx_gebruiker(), OLD.status, OLD.status, kis_ctx_toelichting());
  END IF;
  IF NEW.verwijderd_op IS NULL AND OLD.verwijderd_op IS NOT NULL THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na)
    VALUES (NEW.bedrijf_id, NEW.id, 'verwijdering_ongedaan', kis_ctx_gebruiker(), OLD.status, OLD.status);
  END IF;

  IF NEW.titel IS DISTINCT FROM OLD.titel THEN velden := array_append(velden, 'titel'); END IF;
  IF NEW.tekst IS DISTINCT FROM OLD.tekst THEN velden := array_append(velden, 'tekst'); END IF;
  IF NEW.categorie IS DISTINCT FROM OLD.categorie THEN velden := array_append(velden, 'categorie'); END IF;
  IF NEW.vertrouwelijk <> OLD.vertrouwelijk THEN velden := array_append(velden, 'vertrouwelijk'); END IF;
  IF cardinality(velden) > 0 THEN
    -- Enkel welke velden wijzigden, nooit de inhoud (die staat in het technisch activiteitenlog).
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, 'aangevuld', kis_ctx_gebruiker(), OLD.status, OLD.status,
            jsonb_build_object('velden', to_jsonb(velden)));
  END IF;

  IF NEW.status <> OLD.status THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, toelichting)
    VALUES (NEW.bedrijf_id, NEW.id, 'status_gewijzigd', kis_ctx_gebruiker(), OLD.status, NEW.status, kis_ctx_toelichting());
  END IF;

  IF NEW.gearchiveerd_op IS NOT NULL AND OLD.gearchiveerd_op IS NULL THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, tijdstip, door, status_voor, status_na, toelichting, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, 'gearchiveerd', NEW.gearchiveerd_op, NEW.gearchiveerd_door, NEW.status, NEW.status,
            CASE WHEN NEW.archief_automatisch THEN NULL ELSE kis_ctx_toelichting() END,
            jsonb_build_object('automatisch', NEW.archief_automatisch));
  END IF;
  IF NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, toelichting)
    VALUES (NEW.bedrijf_id, NEW.id, 'verwijderd', NEW.verwijderd_door, NEW.status, NEW.status, NEW.verwijder_reden);
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER logboekitem_gebeurtenis AFTER INSERT OR UPDATE ON "logboekitem"
  FOR EACH ROW EXECUTE FUNCTION kis_logboek_gebeurtenis_noteren();
--> statement-breakpoint

-- Bijlagen: toevoegen en loskoppelen komen in de historiek (bestandsnaam,
-- geen inhoud). Bijlagen bij de eerste invoer niet apart: die horen bij "aangemaakt".
CREATE OR REPLACE FUNCTION kis_logboek_bijlage_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l record;
  naam text;
BEGIN
  IF NEW.eigenaar_type <> 'logboekitem' THEN RETURN NULL; END IF;
  SELECT id, bedrijf_id, status, aangemaakt_op INTO l FROM logboekitem
    WHERE id::text = NEW.eigenaar_id AND bedrijf_id = NEW.bedrijf_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT b.naam INTO naam FROM bestand b WHERE b.id = NEW.bestand_id;
  IF TG_OP = 'INSERT' AND l.aangemaakt_op <> now() THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, gegevens)
    VALUES (l.bedrijf_id, l.id, 'bijlage_toegevoegd', NEW.toegevoegd_door, l.status, l.status, jsonb_build_object('naam', naam));
  ELSIF TG_OP = 'UPDATE' AND NEW.beeindigd_op IS NOT NULL AND OLD.beeindigd_op IS NULL THEN
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, gegevens)
    VALUES (l.bedrijf_id, l.id, 'bijlage_losgekoppeld', NEW.beeindigd_door, l.status, l.status, jsonb_build_object('naam', naam));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bestand_gebruik_logboek AFTER INSERT OR UPDATE ON "bestand_gebruik"
  FOR EACH ROW EXECUTE FUNCTION kis_logboek_bijlage_noteren();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_logboek_gebeurtenis_onveranderlijk() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'De historiek van het logboek kan niet gewijzigd of verwijderd worden.';
END
$$;
--> statement-breakpoint
CREATE TRIGGER logboek_gebeurtenis_onveranderlijk BEFORE UPDATE OR DELETE ON "logboek_gebeurtenis"
  FOR EACH ROW EXECUTE FUNCTION kis_logboek_gebeurtenis_onveranderlijk();
--> statement-breakpoint

-- Bestaande items uit stap 3 krijgen hun registratie als eerste gebeurtenis.
INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, tijdstip, door, status_voor, status_na)
SELECT bedrijf_id, id, 'aangemaakt', aangemaakt_op, aangemaakt_door, 'nieuw', 'nieuw'
FROM logboekitem ORDER BY aangemaakt_op, volgnummer;
--> statement-breakpoint
-- Statussen konden in stap 3 niet wijzigen; mocht een item toch al een andere status hebben, dan wordt dat zichtbaar vastgelegd.
INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, tijdstip, door, status_voor, status_na, toelichting)
SELECT bedrijf_id, id, 'status_gewijzigd', gewijzigd_op, NULL, 'nieuw', status, 'Overgenomen bij invoering van de historiek'
FROM logboekitem WHERE status <> 'nieuw';
--> statement-breakpoint

/* ---------------- Koppelingen ---------------- */

CREATE OR REPLACE FUNCTION kis_koppeling_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kant record;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.bron_type <> OLD.bron_type OR NEW.bron_id <> OLD.bron_id
       OR NEW.doel_type <> OLD.doel_type OR NEW.doel_id <> OLD.doel_id OR NEW.gekoppeld_op <> OLD.gekoppeld_op
       OR NEW.gekoppeld_door <> OLD.gekoppeld_door
       OR (OLD.ontkoppeld_op IS NOT NULL AND NEW.ontkoppeld_op IS DISTINCT FROM OLD.ontkoppeld_op) THEN
      RAISE EXCEPTION 'Een koppeling kan enkel ontkoppeld worden, niet gewijzigd.';
    END IF;
    IF NEW.ontkoppeld_op IS NOT NULL AND OLD.ontkoppeld_op IS NULL THEN
      NEW.ontkoppeld_op := now();
      NEW.ontkoppeld_door := coalesce(kis_ctx_gebruiker(), NEW.ontkoppeld_door);
    END IF;
    RETURN NEW;
  END IF;
  NEW.gekoppeld_op := now();
  NEW.gekoppeld_door := coalesce(kis_ctx_gebruiker(), NEW.gekoppeld_door);
  NEW.ontkoppeld_op := NULL; NEW.ontkoppeld_door := NULL;
  -- Een logboekitem aan een van beide kanten moet bestaan in hetzelfde bedrijf en niet verwijderd zijn.
  FOR kant IN SELECT * FROM (VALUES (NEW.bron_type, NEW.bron_id), (NEW.doel_type, NEW.doel_id)) AS v(t, i) WHERE t = 'logboekitem' LOOP
    PERFORM 1 FROM logboekitem l WHERE l.id::text = kant.i AND l.bedrijf_id = NEW.bedrijf_id AND l.verwijderd_op IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'KIS_LOGBOEK_ONBEKEND: dit logboekitem bestaat niet (meer) en kan niet gekoppeld worden.';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER koppeling_bewaken BEFORE INSERT OR UPDATE ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_koppeling_bewaken();
--> statement-breakpoint

-- Een nieuwe koppeling is activiteit: laatste activiteit wordt nu en een
-- gearchiveerd item komt terug uit het archief. Ontkoppelen telt niet als activiteit.
CREATE OR REPLACE FUNCTION kis_koppeling_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kant record;
  l record;
BEGIN
  FOR kant IN SELECT * FROM (VALUES (NEW.bron_type, NEW.bron_id, NEW.doel_type, NEW.doel_id),
                                    (NEW.doel_type, NEW.doel_id, NEW.bron_type, NEW.bron_id)) AS v(t, i, ander_t, ander_i)
              WHERE t = 'logboekitem' LOOP
    SELECT id, bedrijf_id, status, gearchiveerd_op INTO l FROM logboekitem
      WHERE id::text = kant.i AND bedrijf_id = NEW.bedrijf_id;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF TG_OP = 'INSERT' THEN
      IF l.gearchiveerd_op IS NOT NULL THEN
        PERFORM set_config('kis.toelichting', 'Automatisch hersteld door een nieuwe koppeling', true);
      END IF;
      UPDATE logboekitem SET laatste_activiteit_op = now(), gearchiveerd_op = NULL WHERE id = l.id;
      PERFORM set_config('kis.toelichting', '', true);
      INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, gegevens)
      VALUES (l.bedrijf_id, l.id, 'gekoppeld', NEW.gekoppeld_door, l.status, l.status,
              jsonb_build_object('koppeling', NEW.id, 'type', kant.ander_t, 'id', kant.ander_i));
    ELSIF NEW.ontkoppeld_op IS NOT NULL AND OLD.ontkoppeld_op IS NULL THEN
      INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, gegevens)
      VALUES (l.bedrijf_id, l.id, 'ontkoppeld', NEW.ontkoppeld_door, l.status, l.status,
              jsonb_build_object('koppeling', NEW.id, 'type', kant.ander_t, 'id', kant.ander_i));
    END IF;
  END LOOP;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER koppeling_noteren AFTER INSERT OR UPDATE ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_koppeling_noteren();
--> statement-breakpoint

/* ---------------- Automatische archivering ---------------- */

CREATE OR REPLACE FUNCTION kis_logboek_archieftermijn(b uuid) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT archief_na_dagen FROM logboek_instelling WHERE bedrijf_id = b), 365)
$$;
--> statement-breakpoint

-- Archiveert items zonder activiteit binnen de termijn, voor één bedrijf (b)
-- of, enkel voor onderhoudsscripts buiten de rijbeveiliging, voor alle (b NULL).
-- Het archieftijdstip is het moment waarop de termijn verstreek, zodat de
-- jaarcijfers niet afhangen van wanneer deze functie toevallig draait.
CREATE OR REPLACE FUNCTION kis_logboek_archiveer(b uuid) RETURNS integer
LANGUAGE sql VOLATILE AS $$
  WITH g AS (
    UPDATE logboekitem l
      SET archief_automatisch = true,
          gearchiveerd_op = l.laatste_activiteit_op + make_interval(days => kis_logboek_archieftermijn(l.bedrijf_id))
    WHERE (b IS NULL OR l.bedrijf_id = b)
      AND l.gearchiveerd_op IS NULL AND l.verwijderd_op IS NULL
      AND l.laatste_activiteit_op + make_interval(days => kis_logboek_archieftermijn(l.bedrijf_id)) <= now()
    RETURNING 1)
  SELECT count(*)::integer FROM g
$$;
--> statement-breakpoint

/* ---------------- Activiteitenlog, rechten en rijbeveiliging ---------------- */

CREATE TRIGGER log_koppeling AFTER INSERT OR UPDATE OR DELETE ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('gekoppeld_door', 'ontkoppeld_door');
--> statement-breakpoint
CREATE TRIGGER log_logboek_instelling AFTER INSERT OR UPDATE OR DELETE ON "logboek_instelling"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

GRANT SELECT ON "logboek_gebeurtenis" TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "koppeling", "logboek_instelling" TO kis_app;
--> statement-breakpoint
ALTER TABLE "logboek_gebeurtenis" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "koppeling" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "logboek_instelling" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY logboek_gebeurtenis_lezen ON "logboek_gebeurtenis" FOR SELECT TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY koppeling_alles ON "koppeling" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY logboek_instelling_alles ON "logboek_instelling" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
