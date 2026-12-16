ALTER TABLE "plan" ADD COLUMN "vorig_gpp_id" uuid;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_vorig_gpp_fk" FOREIGN KEY ("vorig_gpp_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plan_een_opvolger" ON "plan" USING btree ("vorig_gpp_id") WHERE "plan"."vorig_gpp_id" is not null;--> statement-breakpoint

/*
 * Rollend GPP (beslist door Rob, 2026-12-15): een GPP loopt 5 jaar en wordt
 * elk jaar geactualiseerd. De actualisering is een nieuw GPP dat een jaar
 * later begint en het vorige vervangt (vorig_gpp_id). Het vervangen GPP blijft
 * bewaard met zijn vaststellingen, maar krijgt geen nieuwe acties meer.
 */
ALTER TABLE "plan" DROP CONSTRAINT "plan_jaren";
--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_jaren" CHECK (
  beginjaar BETWEEN 2000 AND 2100
  AND (soort <> 'jap' OR eindjaar = beginjaar)
  AND (soort <> 'gpp' OR eindjaar = beginjaar + 4)
  AND (soort = 'jap' OR gpp_id IS NULL)
  AND (soort = 'gpp' OR vorig_gpp_id IS NULL));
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
        OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door
        OR NEW.vorig_gpp_id IS DISTINCT FROM OLD.vorig_gpp_id THEN
    RAISE EXCEPTION 'Soort, registratie en voorganger van een plan kunnen niet gewijzigd worden.';
  END IF;
  IF NEW.soort = 'gpp' THEN
    IF NEW.vorig_gpp_id IS NOT NULL THEN
      SELECT soort, beginjaar, eindjaar INTO g FROM plan WHERE id = NEW.vorig_gpp_id AND bedrijf_id = NEW.bedrijf_id;
      IF NOT FOUND OR g.soort <> 'gpp' THEN
        RAISE EXCEPTION 'KIS_GPP_ONBEKEND: kies een globaal preventieplan van dit bedrijf.';
      END IF;
      IF NEW.beginjaar NOT BETWEEN g.beginjaar + 1 AND g.eindjaar + 1 THEN
        RAISE EXCEPTION 'KIS_GPP_ACTUALISEREN: een actualisering begint na het begin en uiterlijk het jaar na het einde van het vorige GPP.';
      END IF;
    END IF;
    -- Overlap telt niet met een vervangen GPP (heeft een opvolger) of met de voorganger zelf.
    PERFORM 1 FROM plan p WHERE p.bedrijf_id = NEW.bedrijf_id AND p.soort = 'gpp' AND p.id <> NEW.id
      AND p.id IS DISTINCT FROM NEW.vorig_gpp_id
      AND p.vorig_gpp_id IS DISTINCT FROM NEW.id
      AND NOT EXISTS (SELECT 1 FROM plan o WHERE o.vorig_gpp_id = p.id)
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
    IF EXISTS (SELECT 1 FROM plan o WHERE o.vorig_gpp_id = NEW.plan_id) THEN
      RAISE EXCEPTION 'KIS_GPP_VERVANGEN: dit GPP is geactualiseerd. Neem de actie op in het nieuwe GPP.';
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
