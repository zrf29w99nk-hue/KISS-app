ALTER TABLE "actie" ADD COLUMN "evaluatie" text;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "vervolg_nodig" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "geevalueerd_op" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "geevalueerd_door" text;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_geevalueerd_door_auth_user_id_fk" FOREIGN KEY ("geevalueerd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- Evaluatie (antwoord Rob op vraag 7, 14/12/2026). Enkel bij een uitgevoerde actie
-- in te vullen (de app bewaakt dat; bij heropenen blijft de vroegere evaluatie zichtbaar in de historiek).
ALTER TABLE "actie" ADD CONSTRAINT "actie_evaluatie_lengte" CHECK (evaluatie IS NULL OR length(evaluatie) <= 2000);
--> statement-breakpoint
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
  FOREACH veld IN ARRAY ARRAY['titel', 'verantwoordelijke_id', 'deadline', 'prioriteit', 'eenheid_id', 'domein', 'status', 'voortgang',
                               'uitgevoerd_op', 'geschrapt_reden', 'vervolg_nodig'] LOOP
    IF (oud -> veld) IS DISTINCT FROM (nieuw -> veld) THEN
      w := w || jsonb_build_array(jsonb_build_object('veld', veld, 'oud', oud -> veld, 'nieuw', nieuw -> veld));
    END IF;
  END LOOP;
  FOREACH veld IN ARRAY ARRAY['omschrijving', 'middelen', 'evaluatie'] LOOP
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
