-- KIS stap 4, aanvulling (beslist door Rob, 8/12/2026): wanneer een item de
-- status Verwerkt krijgt, legt de historiek automatisch vast naar welke
-- hoofdstukken het op dat moment gekoppeld is. Geen verplichte toelichting.

-- Actieve koppeldoelen van een logboekitem, als lijst {type, id}, oudste eerst.
CREATE OR REPLACE FUNCTION kis_logboek_koppeldoelen(i uuid, b uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('type', d.t, 'id', d.i) ORDER BY d.op), '[]'::jsonb)
  FROM (
    SELECT k.doel_type AS t, k.doel_id AS i, k.gekoppeld_op AS op FROM koppeling k
      WHERE k.bedrijf_id = b AND k.ontkoppeld_op IS NULL AND k.bron_type = 'logboekitem' AND k.bron_id = i::text
    UNION ALL
    SELECT k.bron_type, k.bron_id, k.gekoppeld_op FROM koppeling k
      WHERE k.bedrijf_id = b AND k.ontkoppeld_op IS NULL AND k.doel_type = 'logboekitem' AND k.doel_id = i::text
  ) d
$$;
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
    -- Bij Verwerkt: automatisch vastleggen naar welke hoofdstukken het item op
    -- dat moment gekoppeld is ("verwerkt naar"). Leeg = nog zonder koppeling.
    INSERT INTO logboek_gebeurtenis (bedrijf_id, logboekitem_id, soort, door, status_voor, status_na, toelichting, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, 'status_gewijzigd', kis_ctx_gebruiker(), OLD.status, NEW.status, kis_ctx_toelichting(),
            CASE WHEN NEW.status = 'verwerkt' THEN jsonb_build_object('koppelingen', kis_logboek_koppeldoelen(NEW.id, NEW.bedrijf_id))
                 ELSE '{}'::jsonb END);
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
