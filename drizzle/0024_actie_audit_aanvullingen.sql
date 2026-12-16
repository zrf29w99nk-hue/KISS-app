ALTER TABLE "actie" ADD COLUMN "verantwoordelijke_functie" text;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "verantwoordelijke_eenheid_id" uuid;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "verantwoordelijke_extern_id" uuid;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "gepland_jaar" integer;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "gepland_jaar_manueel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "actie" ADD COLUMN "codex_boek" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "aantal_werknemers" integer;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "categorie_onderneming" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "ipa_opleidingsniveau" text;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_verantw_eenheid_fk" FOREIGN KEY ("verantwoordelijke_eenheid_id","bedrijf_id") REFERENCES "public"."organisatie_eenheid"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_verantw_extern_fk" FOREIGN KEY ("verantwoordelijke_extern_id","bedrijf_id") REFERENCES "public"."externe_organisatie"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

/*
 * Aanvullingen na het voorbeeldwerkboek interne audit (BESLIST Rob, 16/12/2026):
 * verantwoordelijke = persoon, functie, afdeling/vestiging of externe
 * organisatie; gepland jaar; Codexboek naast het domein; profielgegevens.
 */
ALTER TABLE "actie" ADD CONSTRAINT "actie_een_verantwoordelijke" CHECK (
  num_nonnulls(verantwoordelijke_id, verantwoordelijke_functie, verantwoordelijke_eenheid_id, verantwoordelijke_extern_id) <= 1);
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_functie_geldig" CHECK (verantwoordelijke_functie IS NULL OR verantwoordelijke_functie ~ '^[a-z_]{1,40}$');
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_gepland_jaar" CHECK (gepland_jaar IS NULL OR gepland_jaar BETWEEN 2000 AND 2100);
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_codex_boek" CHECK (
  codex_boek IS NULL OR codex_boek IN ('I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'andere'));
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_profiel_audit" CHECK (
  (aantal_werknemers IS NULL OR aantal_werknemers BETWEEN 0 AND 1000000)
  AND (categorie_onderneming IS NULL OR categorie_onderneming IN ('A', 'B', 'C', 'D'))
  AND (ipa_opleidingsniveau IS NULL OR ipa_opleidingsniveau ~ '^[a-z0-9_]{1,40}$'));
--> statement-breakpoint

-- Een nieuwe of gewijzigde afdeling/externe organisatie als verantwoordelijke moet nog lopen.
CREATE OR REPLACE FUNCTION kis_actie_verantwoordelijke_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.verantwoordelijke_eenheid_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.verantwoordelijke_eenheid_id IS DISTINCT FROM OLD.verantwoordelijke_eenheid_id) THEN
    IF NOT EXISTS (SELECT 1 FROM organisatie_eenheid e WHERE e.id = NEW.verantwoordelijke_eenheid_id
                   AND e.bedrijf_id = NEW.bedrijf_id AND e.opgeheven_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_VERANTW_EENHEID: kies een bestaande vestiging of afdeling als verantwoordelijke.';
    END IF;
  END IF;
  IF NEW.verantwoordelijke_extern_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.verantwoordelijke_extern_id IS DISTINCT FROM OLD.verantwoordelijke_extern_id) THEN
    IF NOT EXISTS (SELECT 1 FROM externe_organisatie x WHERE x.id = NEW.verantwoordelijke_extern_id
                   AND x.bedrijf_id = NEW.bedrijf_id AND (x.tot IS NULL OR x.tot >= kis_vandaag())) THEN
      RAISE EXCEPTION 'KIS_VERANTW_EXTERN: kies een lopende externe organisatie als verantwoordelijke.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER actie_verantwoordelijke_bewaken BEFORE INSERT OR UPDATE ON "actie"
  FOR EACH ROW EXECUTE FUNCTION kis_actie_verantwoordelijke_bewaken();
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
  FOREACH veld IN ARRAY ARRAY['titel', 'verantwoordelijke_id', 'verantwoordelijke_functie', 'verantwoordelijke_eenheid_id',
                               'verantwoordelijke_extern_id', 'deadline', 'gepland_jaar', 'prioriteit', 'eenheid_id', 'domein',
                               'codex_boek', 'status', 'voortgang', 'uitgevoerd_op', 'geschrapt_reden', 'vervolg_nodig'] LOOP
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
--> statement-breakpoint

-- Momentopname: verantwoordelijke van elke soort, gepland jaar en Codexboek.
CREATE OR REPLACE FUNCTION kis_plan_momentopname(pid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'plan', jsonb_build_object('soort', p.soort, 'titel', p.titel, 'inleiding', p.inleiding,
                               'beginjaar', p.beginjaar, 'eindjaar', p.eindjaar),
    'acties', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
          'id', a.id, 'nummer', 'ACT-' || a.jaar || '-' || lpad(a.volgnummer::text, 4, '0'),
          'titel', a.titel,
          'verantwoordelijke_id', coalesce(a.verantwoordelijke_id::text, 'f:' || a.verantwoordelijke_functie,
                                           a.verantwoordelijke_eenheid_id::text, a.verantwoordelijke_extern_id::text),
          'verantwoordelijke', coalesce(v.voornaam || ' ' || v.achternaam, ve.naam, vx.naam),
          'verantwoordelijke_functie', a.verantwoordelijke_functie,
          'deadline', a.deadline, 'gepland_jaar', a.gepland_jaar, 'prioriteit', a.prioriteit, 'status', a.status,
          'voortgang', a.voortgang, 'domein', d.naam, 'codex_boek', a.codex_boek, 'eenheid', e.naam)
        ORDER BY a.jaar, a.volgnummer)
      FROM planopname o
      JOIN actie a ON a.id = o.actie_id AND a.bedrijf_id = o.bedrijf_id
      LEFT JOIN persoon v ON v.id = a.verantwoordelijke_id
      LEFT JOIN organisatie_eenheid ve ON ve.id = a.verantwoordelijke_eenheid_id
      LEFT JOIN externe_organisatie vx ON vx.id = a.verantwoordelijke_extern_id
      LEFT JOIN actie_domein d ON d.bedrijf_id = a.bedrijf_id AND d.code = a.domein
      LEFT JOIN organisatie_eenheid e ON e.id = a.eenheid_id
      WHERE o.plan_id = p.id AND o.verwijderd_op IS NULL AND a.verwijderd_op IS NULL), '[]'::jsonb))
  FROM plan p WHERE p.id = pid
$$;
