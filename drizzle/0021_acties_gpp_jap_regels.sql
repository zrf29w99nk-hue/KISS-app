-- KIS stap 8: acties, GPP en JAP (BESLIST door Rob, 14/12/2026).
--
-- 1. Domeinen per bedrijf (basislijst, zoals documentsoorten). VOORSTEL-lijst,
--    geen wettelijke opsomming.
-- 2. Actie: bestaat één keer, nummer ACT-jaar-volgnr, regels voor status,
--    voortgang, verantwoordelijke (actieve persoon), deadline (eerste deadline
--    blijft bewaard), vergissing wissen binnen 24 uur.
-- 3. Historiek van een actie (enkel triggers schrijven).
-- 4. Bronvermelding (vast, onveranderlijk) en koppelingen naar acties.
-- 5. Plannen: GPP (periode, geen overlap) en JAP (één per jaar, binnen het GPP).
-- 6. Planopname: verwijzing, uit het plan halen = markering.
-- 7. Vaststelling: versie, datum, vaste momentopname gemaakt door de databank.
--
-- Wettelijke inhoud en periodiciteit van GPP en JAP legt KIS niet op
-- (TE VALIDEREN, Codex boek I titel 2).

/* ---------------- 1. Domeinen ---------------- */

ALTER TABLE "actie_domein" ADD CONSTRAINT "actie_domein_code_vorm" CHECK (code ~ '^[a-z0-9_]{1,40}$');
--> statement-breakpoint
ALTER TABLE "actie_domein" ADD CONSTRAINT "actie_domein_naam_lengte" CHECK (length(btrim(naam)) BETWEEN 1 AND 60);
--> statement-breakpoint
CREATE UNIQUE INDEX "actie_domein_naam_uniek" ON "actie_domein" ("bedrijf_id", lower(naam));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_actie_standaarddomeinen(b uuid, door text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO actie_domein (bedrijf_id, code, naam, volgorde, standaard, aangemaakt_door, gewijzigd_door)
  SELECT b, s.code, s.naam, s.volgorde, true, door, door
  FROM (VALUES ('veiligheid', 'Veiligheid', 10), ('gezondheid', 'Gezondheid', 20), ('psychosociaal', 'Psychosociale aspecten', 30),
               ('ergonomie', 'Ergonomie', 40), ('arbeidshygiene', 'Arbeidshygiëne', 50), ('verfraaiing', 'Verfraaiing van de werkplaatsen', 60),
               ('milieu', 'Milieu', 70), ('brand_nood', 'Brand en noodsituaties', 80), ('andere', 'Andere', 90))
       AS s(code, naam, volgorde)
  ON CONFLICT (bedrijf_id, code) DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_actie_standaarddomeinen(uuid, text) FROM PUBLIC;
--> statement-breakpoint
SELECT kis_actie_standaarddomeinen(id, aangemaakt_door) FROM bedrijf;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_bedrijf_standaarddomeinen() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM kis_actie_standaarddomeinen(NEW.id, NEW.aangemaakt_door);
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bedrijf_standaarddomeinen AFTER INSERT ON "bedrijf"
  FOR EACH ROW EXECUTE FUNCTION kis_bedrijf_standaarddomeinen();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_actie_domein_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.code <> OLD.code OR NEW.standaard <> OLD.standaard
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'De code van een domein kan niet gewijzigd worden. Wijzig de naam of maak een nieuw domein.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER actie_domein_bewaken BEFORE UPDATE ON "actie_domein"
  FOR EACH ROW EXECUTE FUNCTION kis_actie_domein_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_actie_domein AFTER INSERT OR UPDATE OR DELETE ON "actie_domein"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- 2. Actie ---------------- */

ALTER TABLE "actie" ADD CONSTRAINT "actie_status_geldig" CHECK (status IN ('open', 'in_uitvoering', 'uitgevoerd', 'geschrapt'));
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_prioriteit_geldig" CHECK (prioriteit IS NULL OR prioriteit IN ('hoog', 'middel', 'laag'));
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_voortgang_bereik" CHECK (voortgang BETWEEN 0 AND 100);
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_uitgevoerd_datum" CHECK ((status = 'uitgevoerd') = (uitgevoerd_op IS NOT NULL));
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_geschrapt_reden" CHECK (
  (status = 'geschrapt') = (geschrapt_reden IS NOT NULL)
  AND (geschrapt_reden IS NULL OR length(btrim(geschrapt_reden)) BETWEEN 1 AND 1000));
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_lengtes" CHECK (
  length(btrim(titel)) BETWEEN 1 AND 200
  AND (omschrijving IS NULL OR length(omschrijving) <= 10000)
  AND (middelen IS NULL OR length(middelen) <= 2000));
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_deadline_bereik" CHECK (deadline IS NULL OR deadline BETWEEN '2000-01-01' AND '2100-12-31');
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_actie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
    NEW.jaar := extract(year FROM NEW.aangemaakt_op AT TIME ZONE 'Europe/Brussels')::integer;
    NEW.volgnummer := kis_volgnummer(NEW.bedrijf_id, 'actie', NEW.jaar);
    NEW.eerste_deadline := NEW.deadline;
    NEW.verwijderd_op := NULL; NEW.verwijderd_door := NULL;
  ELSE
    IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.jaar <> OLD.jaar OR NEW.volgnummer <> OLD.volgnummer
       OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
      RAISE EXCEPTION 'Nummer, registratie en auteur van een actie kunnen niet gewijzigd worden.';
    END IF;
    IF OLD.verwijderd_op IS NOT NULL THEN
      RAISE EXCEPTION 'KIS_ACTIE_VERWIJDERD: deze actie is gewist.';
    END IF;
    NEW.eerste_deadline := coalesce(OLD.eerste_deadline, NEW.deadline);
    IF NEW.verwijderd_op IS NOT NULL THEN
      -- Enkel een vergissing: door wie ze aanmaakte, binnen 24 uur, zonder koppelingen of planopname.
      IF OLD.aangemaakt_door IS DISTINCT FROM kis_ctx_gebruiker() OR OLD.aangemaakt_op < now() - interval '24 hours' THEN
        RAISE EXCEPTION 'KIS_ACTIE_WISSEN: enkel wie de actie aanmaakte kan ze binnen 24 uur wissen. Schrap de actie met een reden.';
      END IF;
      IF EXISTS (SELECT 1 FROM planopname p WHERE p.actie_id = NEW.id)
         OR EXISTS (SELECT 1 FROM koppeling k WHERE k.bedrijf_id = NEW.bedrijf_id AND k.ontkoppeld_op IS NULL
                    AND ((k.doel_type = 'actie' AND k.doel_id = NEW.id::text) OR (k.bron_type = 'actie' AND k.bron_id = NEW.id::text)))
         OR EXISTS (SELECT 1 FROM actie_bron b WHERE b.actie_id = NEW.id) THEN
        RAISE EXCEPTION 'KIS_ACTIE_WISSEN: deze actie staat in een plan of is gekoppeld. Schrap de actie met een reden.';
      END IF;
      NEW.verwijderd_op := now();
      NEW.verwijderd_door := kis_ctx_gebruiker();
    END IF;
  END IF;

  IF NEW.verantwoordelijke_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.verantwoordelijke_id IS DISTINCT FROM OLD.verantwoordelijke_id) THEN
    IF NOT EXISTS (SELECT 1 FROM persoon p WHERE p.id = NEW.verantwoordelijke_id AND p.bedrijf_id = NEW.bedrijf_id AND p.inactief_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_PERSOON_INACTIEF: kies een actieve persoon uit het bedrijfsprofiel als verantwoordelijke.';
    END IF;
  END IF;
  IF NEW.eenheid_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.eenheid_id IS DISTINCT FROM OLD.eenheid_id) THEN
    IF NOT EXISTS (SELECT 1 FROM organisatie_eenheid e WHERE e.id = NEW.eenheid_id AND e.bedrijf_id = NEW.bedrijf_id AND e.opgeheven_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_EENHEID_OPGEHEVEN: deze vestiging of afdeling is opgeheven.';
    END IF;
  END IF;
  IF NEW.domein IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.domein IS DISTINCT FROM OLD.domein) THEN
    IF NOT EXISTS (SELECT 1 FROM actie_domein d WHERE d.bedrijf_id = NEW.bedrijf_id AND d.code = NEW.domein AND d.actief) THEN
      RAISE EXCEPTION 'KIS_DOMEIN_ONGELDIG: dit domein bestaat niet of is uitgeschakeld.';
    END IF;
  END IF;
  IF NEW.uitgevoerd_op IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.uitgevoerd_op IS DISTINCT FROM OLD.uitgevoerd_op) THEN
    IF NEW.uitgevoerd_op > kis_vandaag() THEN
      RAISE EXCEPTION 'KIS_UITGEVOERD_TOEKOMST: de datum van uitvoering ligt in de toekomst.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER actie_bewaken BEFORE INSERT OR UPDATE ON "actie"
  FOR EACH ROW EXECUTE FUNCTION kis_actie_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_actie AFTER INSERT OR UPDATE OR DELETE ON "actie"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door', 'eerste_deadline');
--> statement-breakpoint

/* ---------------- 3. Historiek van een actie ---------------- */

CREATE OR REPLACE FUNCTION kis_actie_gebeurtenis_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w jsonb := '[]'::jsonb;
  veld text;
  oud jsonb := to_jsonb(OLD);
  nieuw jsonb := to_jsonb(NEW);
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, tijdstip, door, toelichting)
    VALUES (NEW.bedrijf_id, NEW.id, 'aangemaakt', NEW.aangemaakt_op, NEW.aangemaakt_door, kis_ctx_toelichting());
    RETURN NULL;
  END IF;
  IF NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL THEN
    INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door)
    VALUES (NEW.bedrijf_id, NEW.id, 'verwijderd', NEW.verwijderd_door);
    RETURN NULL;
  END IF;
  -- Waarden van korte velden worden bewaard (oud en nieuw); van lange teksten enkel dat ze wijzigden.
  FOREACH veld IN ARRAY ARRAY['titel', 'verantwoordelijke_id', 'deadline', 'prioriteit', 'eenheid_id', 'domein', 'status', 'voortgang',
                               'uitgevoerd_op', 'geschrapt_reden'] LOOP
    IF (oud -> veld) IS DISTINCT FROM (nieuw -> veld) THEN
      w := w || jsonb_build_array(jsonb_build_object('veld', veld, 'oud', oud -> veld, 'nieuw', nieuw -> veld));
    END IF;
  END LOOP;
  FOREACH veld IN ARRAY ARRAY['omschrijving', 'middelen'] LOOP
    IF (oud -> veld) IS DISTINCT FROM (nieuw -> veld) THEN
      w := w || jsonb_build_array(jsonb_build_object('veld', veld));
    END IF;
  END LOOP;
  IF jsonb_array_length(w) > 0 OR kis_ctx_toelichting() IS NOT NULL THEN
    INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door, toelichting, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, CASE WHEN jsonb_array_length(w) > 0 THEN 'gewijzigd' ELSE 'notitie' END,
            kis_ctx_gebruiker(), kis_ctx_toelichting(), jsonb_build_object('wijzigingen', w));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER actie_gebeurtenis_noteren AFTER INSERT OR UPDATE ON "actie"
  FOR EACH ROW EXECUTE FUNCTION kis_actie_gebeurtenis_noteren();
--> statement-breakpoint

/* ---------------- 4. Bronvermelding en koppelingen ---------------- */

ALTER TABLE "actie_bron" ADD CONSTRAINT "actie_bron_lengtes" CHECK (
  length(bron_nummer) BETWEEN 1 AND 40 AND length(bron_titel) BETWEEN 1 AND 500
  AND (bron_tekst IS NULL OR length(bron_tekst) <= 20000) AND (bron_auteur IS NULL OR length(bron_auteur) <= 200));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kis_actie_bron_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.vastgelegd_op := now();
  IF NOT EXISTS (SELECT 1 FROM koppeling k WHERE k.id = NEW.koppeling_id AND k.bedrijf_id = NEW.bedrijf_id
                 AND k.doel_type = 'actie' AND k.doel_id = NEW.actie_id::text
                 AND k.bron_type = NEW.bron_type AND k.bron_id = NEW.bron_id) THEN
    RAISE EXCEPTION 'Een bronvermelding hoort bij een koppeling naar dezelfde actie.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER actie_bron_bewaken BEFORE INSERT ON "actie_bron"
  FOR EACH ROW EXECUTE FUNCTION kis_actie_bron_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_actie_bron AFTER INSERT OR UPDATE OR DELETE ON "actie_bron"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('bron_tekst');
--> statement-breakpoint

-- Een actie aan een van beide kanten van een koppeling moet bestaan in hetzelfde bedrijf en niet gewist zijn.
CREATE OR REPLACE FUNCTION kis_koppeling_actie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kant record;
BEGIN
  FOR kant IN SELECT * FROM (VALUES (NEW.bron_type, NEW.bron_id), (NEW.doel_type, NEW.doel_id)) AS v(t, i) WHERE t = 'actie' LOOP
    PERFORM 1 FROM actie a WHERE a.id::text = kant.i AND a.bedrijf_id = NEW.bedrijf_id AND a.verwijderd_op IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'KIS_ACTIE_ONBEKEND: deze actie bestaat niet (meer) en kan niet gekoppeld worden.';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER koppeling_actie_bewaken BEFORE INSERT ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_koppeling_actie_bewaken();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_koppeling_actie_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kant record;
BEGIN
  FOR kant IN SELECT * FROM (VALUES (NEW.bron_type, NEW.bron_id, NEW.doel_type, NEW.doel_id),
                                    (NEW.doel_type, NEW.doel_id, NEW.bron_type, NEW.bron_id)) AS v(t, i, ander_t, ander_i)
              WHERE t = 'actie' LOOP
    IF TG_OP = 'INSERT' THEN
      INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door, gegevens)
      VALUES (NEW.bedrijf_id, kant.i::uuid, 'gekoppeld', NEW.gekoppeld_door,
              jsonb_build_object('koppeling', NEW.id, 'type', kant.ander_t, 'id', kant.ander_i));
    ELSIF NEW.ontkoppeld_op IS NOT NULL AND OLD.ontkoppeld_op IS NULL THEN
      INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door, gegevens)
      VALUES (NEW.bedrijf_id, kant.i::uuid, 'ontkoppeld', NEW.ontkoppeld_door,
              jsonb_build_object('koppeling', NEW.id, 'type', kant.ander_t, 'id', kant.ander_i));
    END IF;
  END LOOP;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER koppeling_actie_noteren AFTER INSERT OR UPDATE ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_koppeling_actie_noteren();
--> statement-breakpoint

/* ---------------- 5. Plannen ---------------- */

ALTER TABLE "plan" ADD CONSTRAINT "plan_soort_geldig" CHECK (soort IN ('gpp', 'jap'));
--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_jaren" CHECK (
  beginjaar BETWEEN 2000 AND 2100 AND eindjaar BETWEEN beginjaar AND beginjaar + 9
  AND (soort <> 'jap' OR eindjaar = beginjaar)
  AND (soort = 'jap' OR gpp_id IS NULL));
--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_lengtes" CHECK (
  length(btrim(titel)) BETWEEN 1 AND 200 AND (inleiding IS NULL OR length(inleiding) <= 20000));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_plan_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
  ELSIF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.soort <> OLD.soort
        OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'Soort en registratie van een plan kunnen niet gewijzigd worden.';
  END IF;
  IF NEW.soort = 'gpp' THEN
    PERFORM 1 FROM plan p WHERE p.bedrijf_id = NEW.bedrijf_id AND p.soort = 'gpp' AND p.id <> NEW.id
      AND p.beginjaar <= NEW.eindjaar AND NEW.beginjaar <= p.eindjaar;
    IF FOUND THEN
      RAISE EXCEPTION 'KIS_GPP_OVERLAP: er bestaat al een globaal preventieplan voor (een deel van) deze periode.';
    END IF;
    IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM plan j WHERE j.gpp_id = NEW.id AND j.beginjaar NOT BETWEEN NEW.beginjaar AND NEW.eindjaar) THEN
      RAISE EXCEPTION 'KIS_GPP_JAP_BUITEN: een jaaractieplan bij dit GPP valt dan buiten de periode.';
    END IF;
  ELSIF NEW.gpp_id IS NOT NULL THEN
    SELECT soort, beginjaar, eindjaar INTO g FROM plan WHERE id = NEW.gpp_id AND bedrijf_id = NEW.bedrijf_id;
    IF NOT FOUND OR g.soort <> 'gpp' THEN
      RAISE EXCEPTION 'KIS_GPP_ONBEKEND: kies een globaal preventieplan van dit bedrijf.';
    END IF;
    IF NEW.beginjaar NOT BETWEEN g.beginjaar AND g.eindjaar THEN
      RAISE EXCEPTION 'KIS_GPP_JAP_BUITEN: het jaar van dit jaaractieplan valt buiten de periode van het gekozen GPP.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER plan_bewaken BEFORE INSERT OR UPDATE ON "plan"
  FOR EACH ROW EXECUTE FUNCTION kis_plan_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_plan AFTER INSERT OR UPDATE OR DELETE ON "plan"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- 6. Planopname ---------------- */

CREATE OR REPLACE FUNCTION kis_planopname_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.opgenomen_op := now();
    NEW.opgenomen_door := coalesce(kis_ctx_gebruiker(), NEW.opgenomen_door);
    NEW.verwijderd_op := NULL; NEW.verwijderd_door := NULL;
    IF NOT EXISTS (SELECT 1 FROM actie a WHERE a.id = NEW.actie_id AND a.bedrijf_id = NEW.bedrijf_id AND a.verwijderd_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_ACTIE_ONBEKEND: deze actie bestaat niet (meer).';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.plan_id <> OLD.plan_id OR NEW.actie_id <> OLD.actie_id
     OR NEW.opgenomen_op <> OLD.opgenomen_op OR NEW.opgenomen_door <> OLD.opgenomen_door
     OR (OLD.verwijderd_op IS NOT NULL AND NEW.verwijderd_op IS DISTINCT FROM OLD.verwijderd_op) THEN
    RAISE EXCEPTION 'Een planopname kan enkel beëindigd worden (actie uit het plan halen), niet gewijzigd.';
  END IF;
  IF NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL THEN
    NEW.verwijderd_op := now();
    NEW.verwijderd_door := coalesce(kis_ctx_gebruiker(), NEW.verwijderd_door);
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER planopname_bewaken BEFORE INSERT OR UPDATE ON "planopname"
  FOR EACH ROW EXECUTE FUNCTION kis_planopname_bewaken();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_planopname_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p record;
BEGIN
  SELECT soort, titel, beginjaar, eindjaar INTO p FROM plan WHERE id = NEW.plan_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door, gegevens)
    VALUES (NEW.bedrijf_id, NEW.actie_id, 'in_plan', NEW.opgenomen_door,
            jsonb_build_object('plan', NEW.plan_id, 'soort', p.soort, 'titel', p.titel, 'beginjaar', p.beginjaar, 'eindjaar', p.eindjaar));
  ELSIF NEW.verwijderd_op IS NOT NULL AND OLD.verwijderd_op IS NULL THEN
    INSERT INTO actie_gebeurtenis (bedrijf_id, actie_id, soort, door, gegevens)
    VALUES (NEW.bedrijf_id, NEW.actie_id, 'uit_plan', NEW.verwijderd_door,
            jsonb_build_object('plan', NEW.plan_id, 'soort', p.soort, 'titel', p.titel, 'beginjaar', p.beginjaar, 'eindjaar', p.eindjaar));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER planopname_noteren AFTER INSERT OR UPDATE ON "planopname"
  FOR EACH ROW EXECUTE FUNCTION kis_planopname_noteren();
--> statement-breakpoint
CREATE TRIGGER log_planopname AFTER INSERT OR UPDATE OR DELETE ON "planopname"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('opgenomen_door', 'verwijderd_door');
--> statement-breakpoint

/* ---------------- 7. Vaststelling met momentopname ---------------- */

-- De huidige inhoud van een plan als vaste momentopname (plan + acties, met namen).
CREATE OR REPLACE FUNCTION kis_plan_momentopname(pid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'plan', jsonb_build_object('soort', p.soort, 'titel', p.titel, 'inleiding', p.inleiding,
                               'beginjaar', p.beginjaar, 'eindjaar', p.eindjaar),
    'acties', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
          'id', a.id, 'nummer', 'ACT-' || a.jaar || '-' || lpad(a.volgnummer::text, 4, '0'),
          'titel', a.titel, 'verantwoordelijke_id', a.verantwoordelijke_id,
          'verantwoordelijke', CASE WHEN v.id IS NULL THEN NULL ELSE v.voornaam || ' ' || v.achternaam END,
          'deadline', a.deadline, 'prioriteit', a.prioriteit, 'status', a.status, 'voortgang', a.voortgang,
          'domein', d.naam, 'eenheid', e.naam)
        ORDER BY a.jaar, a.volgnummer)
      FROM planopname o
      JOIN actie a ON a.id = o.actie_id AND a.bedrijf_id = o.bedrijf_id
      LEFT JOIN persoon v ON v.id = a.verantwoordelijke_id
      LEFT JOIN actie_domein d ON d.bedrijf_id = a.bedrijf_id AND d.code = a.domein
      LEFT JOIN organisatie_eenheid e ON e.id = a.eenheid_id
      WHERE o.plan_id = p.id AND o.verwijderd_op IS NULL AND a.verwijderd_op IS NULL), '[]'::jsonb))
  FROM plan p WHERE p.id = pid
$$;
--> statement-breakpoint

ALTER TABLE "plan_vaststelling" ADD CONSTRAINT "plan_vaststelling_vermelding" CHECK (vermelding IS NULL OR length(vermelding) <= 1000);
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_plan_vaststelling_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Een vaststelling kan niet gewijzigd worden. Stel het plan opnieuw vast.';
  END IF;
  PERFORM 1 FROM plan WHERE id = NEW.plan_id AND bedrijf_id = NEW.bedrijf_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onbekend plan.'; END IF;
  IF NEW.vastgesteld_op > kis_vandaag() THEN
    RAISE EXCEPTION 'KIS_VASTGESTELD_TOEKOMST: de datum van vaststelling ligt in de toekomst.';
  END IF;
  NEW.versie := coalesce((SELECT max(versie) FROM plan_vaststelling WHERE plan_id = NEW.plan_id), 0) + 1;
  NEW.geregistreerd_op := now();
  NEW.geregistreerd_door := coalesce(kis_ctx_gebruiker(), NEW.geregistreerd_door);
  NEW.momentopname := kis_plan_momentopname(NEW.plan_id);
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER plan_vaststelling_bewaken BEFORE INSERT OR UPDATE ON "plan_vaststelling"
  FOR EACH ROW EXECUTE FUNCTION kis_plan_vaststelling_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_plan_vaststelling AFTER INSERT OR UPDATE OR DELETE ON "plan_vaststelling"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('momentopname', 'geregistreerd_door');
--> statement-breakpoint

/* ---------------- Rijbeveiliging en rechten ---------------- */

GRANT SELECT, INSERT, UPDATE ON "actie_domein", "actie", "plan", "planopname" TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "actie_bron", "plan_vaststelling" TO kis_app;
--> statement-breakpoint
GRANT SELECT ON "actie_gebeurtenis" TO kis_app;
--> statement-breakpoint
ALTER TABLE "actie_domein" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "actie" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "actie_gebeurtenis" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "actie_bron" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "planopname" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan_vaststelling" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY actie_domein_alles ON "actie_domein" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY actie_alles ON "actie" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY actie_gebeurtenis_lezen ON "actie_gebeurtenis" FOR SELECT TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY actie_bron_alles ON "actie_bron" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY plan_alles ON "plan" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY planopname_alles ON "planopname" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY plan_vaststelling_alles ON "plan_vaststelling" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
