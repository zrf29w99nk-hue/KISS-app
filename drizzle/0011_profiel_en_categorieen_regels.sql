-- KIS stap 5: regels voor bedrijfsprofiel deel I en de logboekcategorieën per bedrijf.
--
-- 1. Bedrijfsidentiteit: vormcontroles.
-- 2. Logboekcategorieën: standaardlijst voor elk bedrijf (ook bestaande),
--    vaste code, nooit verwijderen (enkel uitschakelen), en de databank
--    weigert een uitgeschakelde of onbekende categorie bij nieuwe invoer.
-- 3. NACE-codes, organisatie-eenheden, personen en roltoewijzingen:
--    rijbeveiliging per bedrijf, geen verwijderrecht, historiek via markering
--    of einddatum, activiteitenlog, en bewaking van de samenhang.

/* ---------------- Hulpfunctie ---------------- */

CREATE OR REPLACE FUNCTION kis_vandaag() RETURNS date LANGUAGE sql STABLE AS
  $$ SELECT (now() AT TIME ZONE 'Europe/Brussels')::date $$;
--> statement-breakpoint

/* ---------------- 1. Bedrijfsidentiteit ---------------- */

ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_ondernemingsnummer_vorm"
  CHECK (ondernemingsnummer IS NULL OR ondernemingsnummer ~ '^[01][0-9]{9}$');
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD CONSTRAINT "bedrijf_tekst_lengtes" CHECK (
  length(btrim(naam)) BETWEEN 1 AND 200
  AND (vennootschapsvorm IS NULL OR length(vennootschapsvorm) <= 100)
  AND (activiteiten IS NULL OR length(activiteiten) <= 4000)
  AND (adres_straat IS NULL OR length(adres_straat) <= 200)
  AND (adres_postcode IS NULL OR length(adres_postcode) <= 20)
  AND (adres_gemeente IS NULL OR length(adres_gemeente) <= 100)
  AND (adres_land IS NULL OR length(adres_land) <= 100)
  AND (telefoon IS NULL OR length(telefoon) <= 50)
  AND (email IS NULL OR length(email) <= 254)
  AND (website IS NULL OR length(website) <= 300));
--> statement-breakpoint

/* ---------------- 2. Logboekcategorieën ---------------- */

ALTER TABLE "logboek_categorie" ADD CONSTRAINT "logboek_categorie_code_vorm" CHECK (code ~ '^[a-z0-9_]{1,40}$');
--> statement-breakpoint
ALTER TABLE "logboek_categorie" ADD CONSTRAINT "logboek_categorie_naam_lengte" CHECK (length(btrim(naam)) BETWEEN 1 AND 40);
--> statement-breakpoint
CREATE UNIQUE INDEX "logboek_categorie_naam_uniek" ON "logboek_categorie" ("bedrijf_id", lower(naam));
--> statement-breakpoint

-- Standaardlijst (VOORSTEL, stap 3). Wie: de aanmaker van het bedrijf.
CREATE OR REPLACE FUNCTION kis_logboek_standaardcategorieen(b uuid, door text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO logboek_categorie (bedrijf_id, code, naam, volgorde, standaard, aangemaakt_door, gewijzigd_door)
  SELECT b, s.code, s.naam, s.volgorde, true, door, door
  FROM (VALUES ('vaststelling', 'Vaststelling', 10), ('suggestie', 'Suggestie', 20), ('incident', 'Incident of ongeval', 30),
               ('melding', 'Melding', 40), ('vraag', 'Vraag', 50), ('agendapunt', 'Agendapunt', 60), ('andere', 'Andere', 70))
       AS s(code, naam, volgorde)
  ON CONFLICT (bedrijf_id, code) DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_logboek_standaardcategorieen(uuid, text) FROM PUBLIC;
--> statement-breakpoint

-- Bestaande bedrijven krijgen de standaardlijst, plus eventuele codes die al in items staan.
SELECT kis_logboek_standaardcategorieen(id, aangemaakt_door) FROM bedrijf;
--> statement-breakpoint
INSERT INTO logboek_categorie (bedrijf_id, code, naam, volgorde, actief, standaard, aangemaakt_door, gewijzigd_door)
SELECT DISTINCT ON (i.bedrijf_id, i.categorie) i.bedrijf_id, i.categorie, left(i.categorie, 40), 900, false, false, b.aangemaakt_door, b.aangemaakt_door
FROM logboekitem i JOIN bedrijf b ON b.id = i.bedrijf_id
WHERE i.categorie IS NOT NULL
ON CONFLICT (bedrijf_id, code) DO NOTHING;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_bedrijf_standaardcategorieen() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM kis_logboek_standaardcategorieen(NEW.id, NEW.aangemaakt_door);
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bedrijf_standaardcategorieen AFTER INSERT ON "bedrijf"
  FOR EACH ROW EXECUTE FUNCTION kis_bedrijf_standaardcategorieen();
--> statement-breakpoint

-- Een item verwijst altijd naar een bestaande categorie van hetzelfde bedrijf.
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_categorie_fk"
  FOREIGN KEY ("bedrijf_id", "categorie") REFERENCES "logboek_categorie" ("bedrijf_id", "code") ON DELETE RESTRICT;
--> statement-breakpoint

-- Nieuwe of gewijzigde categorie in een item: enkel een actieve. Een item dat
-- al een (later uitgeschakelde) categorie had, mag die behouden.
CREATE OR REPLACE FUNCTION kis_logboekitem_categorie_controle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.categorie IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.categorie IS DISTINCT FROM OLD.categorie) THEN
    IF NOT EXISTS (SELECT 1 FROM logboek_categorie c WHERE c.bedrijf_id = NEW.bedrijf_id AND c.code = NEW.categorie AND c.actief) THEN
      RAISE EXCEPTION 'KIS_CATEGORIE_ONGELDIG: deze categorie bestaat niet of is uitgeschakeld.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER logboekitem_categorie_controle BEFORE INSERT OR UPDATE OF categorie ON "logboekitem"
  FOR EACH ROW EXECUTE FUNCTION kis_logboekitem_categorie_controle();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_logboek_categorie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.code <> OLD.code OR NEW.standaard <> OLD.standaard
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'De code van een categorie kan niet gewijzigd worden. Wijzig de naam of maak een nieuwe categorie.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER logboek_categorie_bewaken BEFORE UPDATE ON "logboek_categorie"
  FOR EACH ROW EXECUTE FUNCTION kis_logboek_categorie_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_logboek_categorie AFTER INSERT OR UPDATE OR DELETE ON "logboek_categorie"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- 3a. NACE-codes ---------------- */

ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_code_vorm" CHECK (code ~ '^[0-9]{2}(\.[0-9]{1,3})?$');
--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_omschrijving_lengte" CHECK (omschrijving IS NULL OR length(omschrijving) <= 300);
--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_beeindiging_volledig" CHECK ((beeindigd_op IS NULL) = (beeindigd_door IS NULL));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kis_bedrijf_nace_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.code <> OLD.code
     OR NEW.toegevoegd_op <> OLD.toegevoegd_op OR NEW.toegevoegd_door <> OLD.toegevoegd_door THEN
    RAISE EXCEPTION 'Een NACE-code kan niet gewijzigd worden. Beëindig ze en voeg de juiste code toe.';
  END IF;
  IF OLD.beeindigd_op IS NOT NULL THEN
    RAISE EXCEPTION 'Een beëindigde NACE-code kan niet meer gewijzigd worden.';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER bedrijf_nace_bewaken BEFORE UPDATE ON "bedrijf_nace"
  FOR EACH ROW EXECUTE FUNCTION kis_bedrijf_nace_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_bedrijf_nace AFTER INSERT OR UPDATE OR DELETE ON "bedrijf_nace"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('toegevoegd_door', 'beeindigd_door');
--> statement-breakpoint

/* ---------------- 3b. Organisatie-eenheden ---------------- */

ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_soort_geldig" CHECK (soort IN ('vestiging', 'afdeling'));
--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_vestiging_bovenaan"
  CHECK (soort <> 'vestiging' OR bovenliggende_id IS NULL);
--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_opheffing_volledig"
  CHECK ((opgeheven_op IS NULL) = (opgeheven_door IS NULL));
--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_lengtes" CHECK (
  length(btrim(naam)) BETWEEN 1 AND 200
  AND (adres_straat IS NULL OR length(adres_straat) <= 200)
  AND (adres_postcode IS NULL OR length(adres_postcode) <= 20)
  AND (adres_gemeente IS NULL OR length(adres_gemeente) <= 100)
  AND (opmerking IS NULL OR length(opmerking) <= 2000));
--> statement-breakpoint
-- Geen twee actieve eenheden met dezelfde naam op dezelfde plaats in de boom.
CREATE UNIQUE INDEX "organisatie_eenheid_naam_uniek" ON "organisatie_eenheid"
  ("bedrijf_id", "soort", coalesce("bovenliggende_id", '00000000-0000-0000-0000-000000000000'::uuid), lower(naam))
  WHERE "opgeheven_op" IS NULL;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_organisatie_eenheid_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  huidige uuid;
  stappen integer := 0;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.soort <> OLD.soort
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door) THEN
    RAISE EXCEPTION 'Soort en herkomst van een vestiging of afdeling kunnen niet gewijzigd worden.';
  END IF;

  -- Bovenliggende eenheid: moet bestaan (zelfde bedrijf: verwijzende sleutel), niet opgeheven zijn, en geen kring vormen.
  IF NEW.bovenliggende_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.bovenliggende_id IS DISTINCT FROM OLD.bovenliggende_id) THEN
    IF EXISTS (SELECT 1 FROM organisatie_eenheid WHERE id = NEW.bovenliggende_id AND opgeheven_op IS NOT NULL) THEN
      RAISE EXCEPTION 'KIS_EENHEID_OPGEHEVEN: de gekozen bovenliggende eenheid is opgeheven.';
    END IF;
    huidige := NEW.bovenliggende_id;
    WHILE huidige IS NOT NULL LOOP
      IF huidige = NEW.id THEN
        RAISE EXCEPTION 'KIS_EENHEID_KRING: een afdeling kan niet onder zichzelf of onder een eigen onderafdeling hangen.';
      END IF;
      stappen := stappen + 1;
      IF stappen > 50 THEN RAISE EXCEPTION 'KIS_EENHEID_KRING: de structuur is te diep.'; END IF;
      SELECT bovenliggende_id INTO huidige FROM organisatie_eenheid WHERE id = huidige;
    END LOOP;
  END IF;

  -- Opheffen: niet zolang er actieve onderdelen of lopende rollen aan hangen.
  IF TG_OP = 'UPDATE' AND NEW.opgeheven_op IS NOT NULL AND OLD.opgeheven_op IS NULL THEN
    IF EXISTS (SELECT 1 FROM organisatie_eenheid WHERE bovenliggende_id = NEW.id AND opgeheven_op IS NULL) THEN
      RAISE EXCEPTION 'KIS_EENHEID_IN_GEBRUIK: hef eerst de onderliggende afdelingen op of verplaats ze.';
    END IF;
    IF EXISTS (SELECT 1 FROM roltoewijzing WHERE eenheid_id = NEW.id AND (tot IS NULL OR tot >= kis_vandaag())) THEN
      RAISE EXCEPTION 'KIS_EENHEID_IN_GEBRUIK: er zijn nog lopende rollen voor deze eenheid. Beëindig die eerst.';
    END IF;
  END IF;
  -- Heropenen onder een opgeheven bovenliggende eenheid kan niet.
  IF TG_OP = 'UPDATE' AND NEW.opgeheven_op IS NULL AND OLD.opgeheven_op IS NOT NULL AND NEW.bovenliggende_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM organisatie_eenheid WHERE id = NEW.bovenliggende_id AND opgeheven_op IS NOT NULL) THEN
      RAISE EXCEPTION 'KIS_EENHEID_OPGEHEVEN: de bovenliggende eenheid is opgeheven. Heropen die eerst.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER organisatie_eenheid_bewaken BEFORE INSERT OR UPDATE ON "organisatie_eenheid"
  FOR EACH ROW EXECUTE FUNCTION kis_organisatie_eenheid_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_organisatie_eenheid AFTER INSERT OR UPDATE OR DELETE ON "organisatie_eenheid"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door', 'opgeheven_door');
--> statement-breakpoint

/* ---------------- 3c. Personen ---------------- */

ALTER TABLE "persoon" ADD CONSTRAINT "persoon_inactief_volledig" CHECK ((inactief_op IS NULL) = (inactief_door IS NULL));
--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_lengtes" CHECK (
  length(btrim(voornaam)) BETWEEN 1 AND 100
  AND length(btrim(achternaam)) BETWEEN 1 AND 100
  AND (functie IS NULL OR length(functie) <= 200)
  AND (email IS NULL OR length(email) <= 254)
  AND (telefoon IS NULL OR length(telefoon) <= 50));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_persoon_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id
     OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door) THEN
    RAISE EXCEPTION 'De herkomst van een persoon kan niet gewijzigd worden.';
  END IF;
  -- Gekoppeld account: enkel iemand die (ooit) toegang tot dit bedrijf kreeg.
  IF NEW.gebruiker_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.gebruiker_id IS DISTINCT FROM OLD.gebruiker_id) THEN
    IF NOT EXISTS (SELECT 1 FROM toegang t WHERE t.bedrijf_id = NEW.bedrijf_id AND t.gebruiker_id = NEW.gebruiker_id) THEN
      RAISE EXCEPTION 'KIS_PERSOON_ACCOUNT: dit account heeft geen toegang tot dit bedrijf.';
    END IF;
  END IF;
  -- Niet meer actief: niet zolang er lopende rollen zijn (niets verandert ongemerkt).
  IF TG_OP = 'UPDATE' AND NEW.inactief_op IS NOT NULL AND OLD.inactief_op IS NULL THEN
    IF EXISTS (SELECT 1 FROM roltoewijzing WHERE persoon_id = NEW.id AND (tot IS NULL OR tot >= kis_vandaag())) THEN
      RAISE EXCEPTION 'KIS_PERSOON_ROLLEN: deze persoon heeft nog lopende rollen. Beëindig die eerst.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER persoon_bewaken BEFORE INSERT OR UPDATE ON "persoon"
  FOR EACH ROW EXECUTE FUNCTION kis_persoon_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_persoon AFTER INSERT OR UPDATE OR DELETE ON "persoon"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door', 'inactief_door');
--> statement-breakpoint

/* ---------------- 3d. Roltoewijzingen ---------------- */

ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_rol_geldig" CHECK (rol IN (
  'zaakvoerder', 'bestuurder', 'directie', 'leidinggevende', 'interne_preventieadviseur', 'vertrouwenspersoon', 'lid_cpbw',
  'hulpverlener', 'interventieploeg', 'contactpersoon', 'andere'));
--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_periode" CHECK (tot IS NULL OR tot >= van);
--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_omschrijving" CHECK (
  (omschrijving IS NULL OR length(btrim(omschrijving)) BETWEEN 1 AND 200)
  AND (rol <> 'andere' OR omschrijving IS NOT NULL));
--> statement-breakpoint
-- Geen twee lopende, identieke toewijzingen (zelfde persoon, rol, eenheid en omschrijving).
CREATE UNIQUE INDEX "roltoewijzing_geen_dubbel" ON "roltoewijzing"
  ("bedrijf_id", "persoon_id", "rol", coalesce("eenheid_id", '00000000-0000-0000-0000-000000000000'::uuid), coalesce("omschrijving", ''))
  WHERE "tot" IS NULL;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_roltoewijzing_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.persoon_id <> OLD.persoon_id
     OR NEW.rol <> OLD.rol OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door) THEN
    RAISE EXCEPTION 'Persoon en rol van een toewijzing kunnen niet gewijzigd worden. Beëindig ze en maak een nieuwe.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM persoon WHERE id = NEW.persoon_id AND inactief_op IS NOT NULL) THEN
      RAISE EXCEPTION 'KIS_PERSOON_INACTIEF: deze persoon is niet meer actief.';
    END IF;
  END IF;
  IF NEW.eenheid_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.eenheid_id IS DISTINCT FROM OLD.eenheid_id) THEN
    IF EXISTS (SELECT 1 FROM organisatie_eenheid WHERE id = NEW.eenheid_id AND opgeheven_op IS NOT NULL) THEN
      RAISE EXCEPTION 'KIS_EENHEID_OPGEHEVEN: deze vestiging of afdeling is opgeheven.';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER roltoewijzing_bewaken BEFORE INSERT OR UPDATE ON "roltoewijzing"
  FOR EACH ROW EXECUTE FUNCTION kis_roltoewijzing_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_roltoewijzing AFTER INSERT OR UPDATE OR DELETE ON "roltoewijzing"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/* ---------------- Rijbeveiliging en rechten ---------------- */

GRANT SELECT, INSERT, UPDATE ON "logboek_categorie", "bedrijf_nace", "organisatie_eenheid", "persoon", "roltoewijzing" TO kis_app;
--> statement-breakpoint
ALTER TABLE "logboek_categorie" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "persoon" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "roltoewijzing" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY logboek_categorie_alles ON "logboek_categorie" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY bedrijf_nace_alles ON "bedrijf_nace" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY organisatie_eenheid_alles ON "organisatie_eenheid" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY persoon_alles ON "persoon" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY roltoewijzing_alles ON "roltoewijzing" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
