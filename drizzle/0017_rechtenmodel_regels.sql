-- KIS: vereenvoudigd rechtenmodel (BESLIST door Rob, 14/12/2026).
--
-- 1. Twee rollen per bedrijf: admin (automatisch alles) en gebruiker.
--    Omzetting: bedrijfsadmin en consultant -> admin; preventiemedewerker en
--    gebruiker -> gebruiker. Het activiteitenlog bewaart de oude rol.
-- 2. Per gebruiker per module een niveau: geen, zien of bewerken.
--    Omzetting: vroegere preventiemedewerker -> logboek en bibliotheek
--    "bewerken", de andere fase 1-modules "zien"; vroegere gebruiker -> alle
--    fase 1-modules "zien" (de standaardinstelling).
-- 3. Persoon: rapporteert aan (rechtstreekse leidinggevende), zonder kringen.

/* ---------------- 1. Rollen ---------------- */

ALTER TABLE "toegang" DROP CONSTRAINT "toegang_rol_geldig";
--> statement-breakpoint

/* ---------------- 2. Moduleniveaus (vóór de omzetting, op basis van de oude rol) ---------------- */

ALTER TABLE "toegang_module" ADD CONSTRAINT "toegang_module_niveau_geldig" CHECK (niveau IN ('geen', 'zien', 'bewerken'));
--> statement-breakpoint
ALTER TABLE "toegang_module" ADD CONSTRAINT "toegang_module_slug_vorm" CHECK (module_slug ~ '^[a-z0-9-]{1,40}$');
--> statement-breakpoint
INSERT INTO toegang_module (bedrijf_id, gebruiker_id, module_slug, niveau, gewijzigd_door)
SELECT DISTINCT ON (t.bedrijf_id, t.gebruiker_id, m.slug) t.bedrijf_id, t.gebruiker_id, m.slug,
  CASE WHEN t.rol = 'preventiemedewerker' AND m.slug IN ('logboek', 'bibliotheek') THEN 'bewerken' ELSE 'zien' END,
  t.toegekend_door
FROM toegang t
CROSS JOIN (VALUES ('logboek'), ('bedrijfsprofiel'), ('bibliotheek'), ('agenda'), ('procedures'), ('audit'),
                   ('gpp-jap'), ('meldingen'), ('inspecties'), ('statistieken')) AS m(slug)
WHERE t.rol IN ('preventiemedewerker', 'gebruiker')
ORDER BY t.bedrijf_id, t.gebruiker_id, m.slug, t.ingetrokken_op IS NULL DESC, t.toegekend_op DESC
ON CONFLICT DO NOTHING;
--> statement-breakpoint

UPDATE "toegang" SET rol = CASE WHEN rol IN ('bedrijfsadmin', 'consultant') THEN 'admin' ELSE 'gebruiker' END
WHERE rol IN ('bedrijfsadmin', 'consultant', 'preventiemedewerker');
--> statement-breakpoint
ALTER TABLE "toegang" ADD CONSTRAINT "toegang_rol_geldig" CHECK (rol IN ('admin', 'gebruiker'));
--> statement-breakpoint

-- Object van een moduleniveau = gebruiker/module, zodat het log zegt voor wie het geldt.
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
          coalesce(volledig ->> 'id',
                   CASE WHEN volledig ? 'gebruiker_id' THEN (volledig ->> 'gebruiker_id') || '/' || (volledig ->> 'module_slug')
                        ELSE volledig ->> 'module_slug' END), handeling, verschil);
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER log_toegang_module AFTER INSERT OR UPDATE OR DELETE ON "toegang_module"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "toegang_module" TO kis_app;
--> statement-breakpoint
ALTER TABLE "toegang_module" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY toegang_module_alles ON "toegang_module" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint

/* ---------------- 3. Rapporteert aan ---------------- */

CREATE OR REPLACE FUNCTION kis_persoon_rapportering_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  huidige uuid;
  stappen integer := 0;
BEGIN
  IF NEW.rapporteert_aan_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.rapporteert_aan_id IS DISTINCT FROM OLD.rapporteert_aan_id) THEN
    IF EXISTS (SELECT 1 FROM persoon WHERE id = NEW.rapporteert_aan_id AND inactief_op IS NOT NULL) THEN
      RAISE EXCEPTION 'KIS_LEIDINGGEVENDE_INACTIEF: de gekozen leidinggevende is niet meer actief.';
    END IF;
    huidige := NEW.rapporteert_aan_id;
    WHILE huidige IS NOT NULL LOOP
      IF huidige = NEW.id THEN
        RAISE EXCEPTION 'KIS_RAPPORTERING_KRING: iemand kan niet (onrechtstreeks) aan zichzelf rapporteren.';
      END IF;
      stappen := stappen + 1;
      IF stappen > 100 THEN RAISE EXCEPTION 'KIS_RAPPORTERING_KRING: de structuur is te diep.'; END IF;
      SELECT rapporteert_aan_id INTO huidige FROM persoon WHERE id = huidige;
    END LOOP;
  END IF;
  -- Niet meer actief: niet zolang iemand nog rechtstreeks aan deze persoon rapporteert.
  IF TG_OP = 'UPDATE' AND NEW.inactief_op IS NOT NULL AND OLD.inactief_op IS NULL THEN
    IF EXISTS (SELECT 1 FROM persoon WHERE rapporteert_aan_id = NEW.id AND inactief_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_RAPPORTERING_IN_GEBRUIK: er rapporteren nog personen aan deze persoon. Wijs hen eerst een andere leidinggevende toe.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER persoon_rapportering_bewaken BEFORE INSERT OR UPDATE ON "persoon"
  FOR EACH ROW EXECUTE FUNCTION kis_persoon_rapportering_bewaken();
