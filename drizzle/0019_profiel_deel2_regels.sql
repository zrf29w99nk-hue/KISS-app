-- KIS stap 7: regels voor bedrijfsprofiel deel II (BESLIST door Rob, 14/12/2026).
--
-- 1. Bedrijf: huisstijlkleur, logo (PNG of JPG van hetzelfde bedrijf, niet
--    verwijderd) en praktische noodgegevens.
-- 2. Vestigingen: praktische noodgegevens (enkel bij een vestiging).
-- 3. Rollen: de eerste interventieploeg wordt gesplitst in brandbestrijding,
--    evacuatie en coördinator noodplan. De oude rol blijft geldig voor
--    bestaande toewijzingen, maar kan niet meer nieuw toegekend worden.
-- 4. Externe organisaties en hun contactpersonen: rijbeveiliging per bedrijf,
--    geen verwijderrecht, historiek via einddatum, activiteitenlog.
-- 5. Documentversie: ondertekend door (persoon van hetzelfde bedrijf) en datum.
--
-- Alle lijsten (soorten, rollen) zijn een VOORSTEL en geen wettelijke
-- opsomming (TE VALIDEREN door de preventieadviseur).

/* ---------------- 1. Bedrijf ---------------- */

ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_huisstijl_kleur_vorm"
  CHECK (huisstijl_kleur IS NULL OR huisstijl_kleur ~ '^#[0-9a-f]{6}$');
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_nood_lengtes" CHECK (
  (nood_verzamelplaats IS NULL OR length(nood_verzamelplaats) <= 1000)
  AND (nood_ehbo IS NULL OR length(nood_ehbo) <= 1000)
  AND (nood_nummers IS NULL OR length(nood_nummers) <= 2000));
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_logo_fk"
  FOREIGN KEY ("logo_bestand_id", "id") REFERENCES "bestand" ("id", "bedrijf_id") ON DELETE RESTRICT;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_bedrijf_logo_controle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.logo_bestand_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.logo_bestand_id IS DISTINCT FROM OLD.logo_bestand_id) THEN
    IF NOT EXISTS (SELECT 1 FROM bestand WHERE id = NEW.logo_bestand_id AND bedrijf_id = NEW.id
                   AND verwijderd_op IS NULL AND fysiek_verwijderd_op IS NULL
                   AND mime_type IN ('image/png', 'image/jpeg')) THEN
      RAISE EXCEPTION 'KIS_LOGO_ONGELDIG: een logo is een PNG- of JPG-bestand van dit bedrijf.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bedrijf_logo_controle BEFORE INSERT OR UPDATE OF logo_bestand_id ON "bedrijf"
  FOR EACH ROW EXECUTE FUNCTION kis_bedrijf_logo_controle();
--> statement-breakpoint

/* ---------------- 2. Noodgegevens per vestiging ---------------- */

ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_nood_enkel_vestiging" CHECK (
  soort = 'vestiging' OR (nood_verzamelplaats IS NULL AND nood_ehbo IS NULL AND nood_nummers IS NULL));
--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_nood_lengtes" CHECK (
  (nood_verzamelplaats IS NULL OR length(nood_verzamelplaats) <= 1000)
  AND (nood_ehbo IS NULL OR length(nood_ehbo) <= 1000)
  AND (nood_nummers IS NULL OR length(nood_nummers) <= 2000));
--> statement-breakpoint

/* ---------------- 3. Rollen ---------------- */

ALTER TABLE "roltoewijzing" DROP CONSTRAINT "roltoewijzing_rol_geldig";
--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_rol_geldig" CHECK (rol IN (
  'zaakvoerder', 'bestuurder', 'directie', 'leidinggevende', 'interne_preventieadviseur', 'vertrouwenspersoon', 'lid_cpbw',
  'hulpverlener', 'brandbestrijding', 'evacuatie', 'coordinator_noodplan', 'interventieploeg', 'contactpersoon', 'andere'));
--> statement-breakpoint

-- De oude rol "interventieploeg" kan niet meer nieuw toegekend worden.
CREATE OR REPLACE FUNCTION kis_roltoewijzing_vervallen_rol() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.rol = 'interventieploeg' THEN
    RAISE EXCEPTION 'KIS_ROL_VERVALLEN: deze rol is opgesplitst. Kies brandbestrijding, evacuatie of coördinator noodplan.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER roltoewijzing_vervallen_rol BEFORE INSERT ON "roltoewijzing"
  FOR EACH ROW EXECUTE FUNCTION kis_roltoewijzing_vervallen_rol();
--> statement-breakpoint

/* ---------------- 4a. Externe organisaties ---------------- */

ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_soort_geldig" CHECK (soort IN (
  'edpbw', 'edtc', 'verzekeraar_ao', 'sociaal_secretariaat', 'hulpdienstenzone', 'andere'));
--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_periode" CHECK (tot IS NULL OR tot >= van);
--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_ondernemingsnummer_vorm"
  CHECK (ondernemingsnummer IS NULL OR ondernemingsnummer ~ '^[01][0-9]{9}$');
--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_lengtes" CHECK (
  length(btrim(naam)) BETWEEN 1 AND 200
  AND (adres_straat IS NULL OR length(adres_straat) <= 200)
  AND (adres_postcode IS NULL OR length(adres_postcode) <= 20)
  AND (adres_gemeente IS NULL OR length(adres_gemeente) <= 100)
  AND (telefoon IS NULL OR length(telefoon) <= 50)
  AND (email IS NULL OR length(email) <= 254)
  AND (website IS NULL OR length(website) <= 300)
  AND (klantnummer IS NULL OR length(klantnummer) <= 100)
  AND (opmerking IS NULL OR length(opmerking) <= 2000));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_externe_organisatie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'De herkomst van een externe organisatie kan niet gewijzigd worden.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER externe_organisatie_bewaken BEFORE UPDATE ON "externe_organisatie"
  FOR EACH ROW EXECUTE FUNCTION kis_externe_organisatie_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_externe_organisatie AFTER INSERT OR UPDATE OR DELETE ON "externe_organisatie"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- 4b. Externe contactpersonen ---------------- */

ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_rol_geldig" CHECK (rol IN (
  'preventieadviseur', 'arbeidsarts', 'dossierbeheerder', 'contactpersoon', 'andere'));
--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_periode" CHECK (tot IS NULL OR tot >= van);
--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_lengtes" CHECK (
  length(btrim(naam)) BETWEEN 1 AND 200
  AND (omschrijving IS NULL OR length(btrim(omschrijving)) BETWEEN 1 AND 200)
  AND (rol <> 'andere' OR omschrijving IS NOT NULL)
  AND (telefoon IS NULL OR length(telefoon) <= 50)
  AND (email IS NULL OR length(email) <= 254));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_externe_contact_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.organisatie_id <> OLD.organisatie_id
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door) THEN
    RAISE EXCEPTION 'Een contactpersoon kan niet naar een andere organisatie verhuizen. Beëindig het contact en maak een nieuw.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM externe_organisatie WHERE id = NEW.organisatie_id AND tot IS NOT NULL AND tot < kis_vandaag()) THEN
      RAISE EXCEPTION 'KIS_ORGANISATIE_BEEINDIGD: deze externe organisatie is beëindigd.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER externe_contact_bewaken BEFORE INSERT OR UPDATE ON "externe_contact"
  FOR EACH ROW EXECUTE FUNCTION kis_externe_contact_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_externe_contact AFTER INSERT OR UPDATE OR DELETE ON "externe_contact"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- 5. Ondertekening van een documentversie ---------------- */

-- Wijzigen kan enkel zolang de versie een concept is: dat bewaakt de
-- bestaande trigger kis_document_versie_bewaken (migratie 0013).
CREATE OR REPLACE FUNCTION kis_document_versie_ondertekening() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.ondertekend_op IS NOT NULL AND NEW.ondertekend_op > kis_vandaag() THEN
    RAISE EXCEPTION 'KIS_ONDERTEKEND_TOEKOMST: de datum van ondertekening ligt in de toekomst.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_versie_ondertekening BEFORE INSERT OR UPDATE OF ondertekend_op ON "document_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_document_versie_ondertekening();
--> statement-breakpoint

/* ---------------- Rijbeveiliging en rechten ---------------- */

GRANT SELECT, INSERT, UPDATE ON "externe_organisatie", "externe_contact" TO kis_app;
--> statement-breakpoint
ALTER TABLE "externe_organisatie" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "externe_contact" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY externe_organisatie_alles ON "externe_organisatie" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY externe_contact_alles ON "externe_contact" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
