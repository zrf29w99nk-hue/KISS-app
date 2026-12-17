/*
 * Interne audit: compliance audit (BESLIST Rob, 16/12/2026).
 *
 * 1. Geldige waarden.
 * 2. Centrale checklijst (platform): versies, eerste versie (104 eisen uit Robs werkboek,
 *    herschreven zonder verwijzingen naar portalen of externe documenten).
 * 3. Audit: nummer, cyclus concept -> geopend -> afgesloten -> (heropenen), eisen bijwerken.
 * 4. Beoordelingen: enkel in een geopende audit, historiek.
 * 5. Afsluiten: elke eis beoordeeld, elke NOK met een (niet-geschrapte) actie;
 *    momentopname; daarna één nieuw concept (of het bestaande bijwerken).
 * 6. Koppelingen met eisen (acties, documenten, logboek).
 * 7. Rijbeveiliging en rechten.
 *
 * "Intern" = vanuit een andere trigger (pg_trigger_depth() > 1), niet rechtstreeks vanuit de app.
 */

/* ---------------- 1. Geldige waarden ---------------- */

ALTER TABLE "checklijst_versie" ADD CONSTRAINT "checklijst_versie_geldig" CHECK (
  soort ~ '^[a-z_]{1,30}$' AND status IN ('concept', 'gepubliceerd') AND versie >= 1
  AND length(titel) BETWEEN 1 AND 200 AND (toelichting IS NULL OR length(toelichting) <= 5000));
--> statement-breakpoint
ALTER TABLE "checklijst_eis" ADD CONSTRAINT "checklijst_eis_geldig" CHECK (
  code ~ '^[A-Za-z0-9_.-]{1,40}$'
  AND boek IN ('I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'andere')
  AND (verwijzing IS NULL OR length(verwijzing) <= 200) AND length(categorie) BETWEEN 1 AND 200
  AND length(eis) BETWEEN 1 AND 5000 AND (actie_titel IS NULL OR length(actie_titel) <= 200)
  AND (actie_toelichting IS NULL OR length(actie_toelichting) <= 10000));
--> statement-breakpoint
ALTER TABLE "audit_eigen_eis" ADD CONSTRAINT "audit_eigen_eis_geldig" CHECK (
  soort ~ '^[a-z_]{1,30}$'
  AND boek IN ('I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'andere')
  AND (verwijzing IS NULL OR length(verwijzing) <= 200) AND length(categorie) BETWEEN 1 AND 200
  AND length(eis) BETWEEN 1 AND 5000 AND (actie_titel IS NULL OR length(actie_titel) <= 200)
  AND (actie_toelichting IS NULL OR length(actie_toelichting) <= 10000));
--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_geldig" CHECK (
  soort ~ '^[a-z_]{1,30}$' AND status IN ('concept', 'geopend', 'afgesloten')
  AND length(titel) BETWEEN 1 AND 200 AND (auditoren IS NULL OR length(auditoren) <= 1000)
  AND (omvang IS NULL OR length(omvang) <= 5000)
  AND (status <> 'afgesloten' OR afgesloten_op IS NOT NULL));
--> statement-breakpoint
ALTER TABLE "audit_vraag" ADD CONSTRAINT "audit_vraag_geldig" CHECK (
  herkomst IN ('checklijst', 'eigen', 'vrij') AND length(sleutel) BETWEEN 1 AND 60
  AND boek IN ('I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'andere')
  AND (verwijzing IS NULL OR length(verwijzing) <= 200) AND length(categorie) BETWEEN 1 AND 200
  AND length(eis) BETWEEN 1 AND 5000 AND (actie_titel IS NULL OR length(actie_titel) <= 200)
  AND (actie_toelichting IS NULL OR length(actie_toelichting) <= 10000)
  AND (resultaat IS NULL OR resultaat IN ('ok', 'nok', 'nvt'))
  AND (vorig_resultaat IS NULL OR vorig_resultaat IN ('ok', 'nok', 'nvt'))
  AND (vaststelling IS NULL OR length(vaststelling) <= 5000)
  AND NOT (vervallen AND resultaat IS NOT NULL));
--> statement-breakpoint
ALTER TABLE "audit_afsluiting" ADD CONSTRAINT "audit_afsluiting_geldig" CHECK (vermelding IS NULL OR length(vermelding) <= 1000);
--> statement-breakpoint

/* ---------------- 2. Centrale checklijst ---------------- */

-- Eerste versie van de centrale checklijst compliance audit: structuur en inhoud uit Robs werkboek (BESLIST Rob 16/12/2026:
-- inhoud gebruiken, zonder verwijzingen naar een klantenzone, portaal of externe documenten). Alle eisen zijn TE VALIDEREN.
INSERT INTO checklijst_versie (id, soort, versie, titel, toelichting, status, gepubliceerd_op)
VALUES ('00000000-0000-4000-8000-000000000001', 'compliance', 1, 'Compliance audit – Codex welzijn op het werk',
  'Eerste versie: 104 eisen, gegroepeerd per boek van de Codex. Eisen, verwijzingen en actievoorstellen zijn te valideren door de preventieadviseur; KIS legt geen wettelijke verplichtingen vast.',
  'gepubliceerd', now());
--> statement-breakpoint
INSERT INTO checklijst_eis (versie_id, code, boek, verwijzing, categorie, eis, actie_titel, actie_toelichting, volgorde) VALUES
  ('00000000-0000-4000-8000-000000000001', 'C-I-01', 'I', 'Titel 2 van boek I', 'Beleidsverklaring', 'De organisatie heeft een beleidsverklaring waarin de directie aangeeft welk belang ze hecht aan veiligheid en gezondheid en welke middelen en acties ze daartegenover zet.', 'Beleidsverklaring welzijn opstellen en bekendmaken', 'De werkgever stippelt een welzijnsbeleid uit. Een beleidsverklaring is daarin een eerste stap: ze toont het engagement van de directie en zegt op welke manier het beleid gerealiseerd wordt. Laat de verklaring ondertekenen door de directie en maak ze bekend aan de medewerkers.', 1),
  ('00000000-0000-4000-8000-000000000001', 'C-I-02', 'I', 'Artikel I.2-7', 'Arbeidsreglement', 'Het arbeidsreglement is beschikbaar op de arbeidsplaats en uitgewerkt volgens de geldende wetgeving (intentieverklaring alcohol en drugs, bijlage psychosociale aspecten)', 'Arbeidsreglement actualiseren en raadpleegbaar maken', 'Het arbeidsreglement moet altijd raadpleegbaar zijn. Hang een bericht op een zichtbare en toegankelijke plaats met de locatie van het reglement. Het reglement bevat afspraken over veilig werken, sancties bij overtredingen, het melden van psychosociale klachten, regels rond alcohol, drugs en medicatie en werkafspraken voor oudere werknemers.', 2),
  ('00000000-0000-4000-8000-000000000001', 'C-I-03', 'I', 'I.2-8', 'GPP', 'Elke organisatie dient in kader van welzijn op het werk een Globaal preventieplan (over 5 jaar) op te stellen.', 'Globaal preventieplan (5 jaar) opstellen', 'Stel op basis van de risicoanalyse een globaal preventieplan op voor de onderneming, met de geplande preventiemaatregelen, de prioriteiten, de middelen en de verantwoordelijken.', 3),
  ('00000000-0000-4000-8000-000000000001', 'C-I-04', 'I', 'I.2-9', 'JAP', 'Elke organisatie dient een jaaractieplan op te stellen. Dit dient gebaseerd te zijn op het beleidsadvies.', 'Jaaractieplan opstellen', 'Stel op basis van het globaal preventieplan en de risicoanalyse een jaaractieplan op met de acties voor het komende jaar.', 4),
  ('00000000-0000-4000-8000-000000000001', 'C-I-05', 'I', 'I.2-17', 'Contactgegevens', 'De werkgever vermeldt op een voor de werknemers gemakkelijk toegankelijke plaats de namen en de contactgegevens van de preventieadviseurs bevoegd voor arbeidsveiligheid, arbeidsgeneeskunde en psychosociale aspecten, en desgevallend de naam en de contactgegevens van de vertrouwenspersoon en van de EDPB.', 'Contactgegevens preventieadviseurs uithangen', 'Zorg dat de namen en contactgegevens van de preventieadviseurs bevoegd voor arbeidsveiligheid, arbeidsgeneeskunde en psychosociale aspecten (en eventueel de vertrouwenspersoon) bekend zijn bij de werknemers. Hang ze uit op een gemakkelijk toegankelijke plaats.', 5),
  ('00000000-0000-4000-8000-000000000001', 'C-I-06', 'I', 'I.2-22 bijlage II.1-3', 'Interne preventiedienst', 'Jaarlijks dient voor 1 april een jaarverslag van de IDPB opgesteld te worden a.d.h.v. de format van de FOD WASO. Dit verslag dient ter beschikking gehouden te worden.', 'Jaarverslag interne dienst PBW opmaken vóór 1 april', 'Maak het jaarverslag van de interne dienst op vóór 1 april volgens het voorgeschreven model van de FOD WASO en bewaar het ter inzage van de inspectiediensten.', 6),
  ('00000000-0000-4000-8000-000000000001', 'C-I-07', 'I', 'I.2-15', 'Onthaal nieuwe medewerkers', 'De werkgever beschikt over een onthaalprocedure (brochure) om nieuwe medewerkers te introduceren in alle aspecten aangaande welzijn op het werk. Het onthaal van uitzendkrachten, jobstudenten en stagiairs dient op eenzelfde wijze te gebeuren als nieuwe medewerkers.', 'Onthaalprocedure en onthaalbrochure opstellen', 'Werk een onthaalbeleid uit: een onthaalgesprek met elk nieuw personeelslid en een onthaalbrochure met de krachtlijnen over welzijn op het werk. Voorzie hetzelfde onthaal voor uitzendkrachten, jobstudenten en stagiairs.', 7),
  ('00000000-0000-4000-8000-000000000001', 'C-I-08', 'I', 'I.2-15', 'Onthaal nieuwe medewerkers', 'De werkgever duidt een meter / peter aan voor de begeleiding van de nieuwe medewerker.', 'Peter/meter aanduiden voor nieuwe medewerkers', 'Het is aangewezen een peter/meter aan nieuwe werknemers toe te wijzen, die verantwoordelijk is voor hun opleiding en begeleiding. Deze ervaren collega treedt zo op als aanspreekpunt bij vragen of onduidelijkheden.', 8),
  ('00000000-0000-4000-8000-000000000001', 'C-I-09', 'I', 'I.2-18', 'Opleiding', 'De werkgever beschikt over een opleidingsmatrix om een overzicht te hebben van alle welzijnsopleidingen, hun geldigheid en of de juiste mensen beschikken over de juiste kwalificaties.', 'Opleidingsmatrix welzijn opstellen en bijhouden', 'Registreer alle veiligheidsopleidingen, zodat aantoonbaar is welke opleidingen plaatsvonden, wie ze volgde en tot wanneer ze geldig zijn. Een opleidingsmatrix geeft dat overzicht.', 9),
  ('00000000-0000-4000-8000-000000000001', 'C-I-10', 'I', 'I.2-18', 'Opleiding', 'De werkgever organiseert periodieke opleidingen en toolboxen.', 'Periodieke opleidingen en toolboxen organiseren', 'Korte overlegmomenten zoals toolboxmeetings ondersteunen het welzijnsbeleid en helpen nieuwe preventiemaatregelen ingang te doen vinden op de werkvloer. Plan ze periodiek en registreer de deelname.', 10),
  ('00000000-0000-4000-8000-000000000001', 'C-I-11', 'I', 'I.2-23', 'Noodplan', 'De werkgever stelt een intern noodplan op.', 'Intern noodplan opstellen en jaarlijks oefenen', 'Stel een intern noodplan op met procedures voor evacuatie, noodhulp en communicatie, en oefen dit jaarlijks met werknemers.', 11),
  ('00000000-0000-4000-8000-000000000001', 'C-I-12', 'I', 'Diverse', 'Voorkomingsbeleid / Aankoopbeleid', 'De werkgever beschikt over een voorkomingsbeleid volgens de 3 groene lichten', 'Voorkomingsbeleid (3 groene lichten) uitwerken', 'Het is aangewezen een voorkomingsbeleid te voorzien in de organisatie.', 12),
  ('00000000-0000-4000-8000-000000000001', 'C-I-13', 'I', 'Diverse', 'Voorkomingsbeleid / Aankoopbeleid', 'De werkgever stelt veiligheids- en gezondheidseisen van machines, PBM, chemische agentia,… op om op te leggen aan mogelijke leveranciers.', 'Aankoopbeleid met veiligheids- en gezondheidseisen opstellen', 'Leg in een aankoopbeleid vast welke veiligheids- en gezondheidseisen gelden bij de aankoop van machines, PBM, chemische producten en andere arbeidsmiddelen. Een fabrikant mag enkel machines op de markt brengen die voldoen aan de essentiële veiligheids- en gezondheidseisen, maar de gebruiker moet zelf zorgen voor een veilig gebruik. Aandachtspunten: CE-markering, instructiekaarten, opleiding, beschermingsmiddelen en onderhoud.', 13),
  ('00000000-0000-4000-8000-000000000001', 'C-I-14', 'I', 'Diverse', 'Werken met derden', 'Bij werken met contractoren dienen er vooraf afspraken gemaakt te worden zodat contractoren op de hoogte zijn van de risico''s bij de organisatie en dat de organisatie op de hoogte is van de risico''s die de contractor binnen brengt (uitwisselen van risicoanalyses tussen opdrachtgever en derden.)', 'Afspraken en risico-uitwisseling met derden organiseren', 'Werken met derden kan extra risico''s meebrengen. Externe werknemers kennen de bedrijfseigen risico''s niet en kunnen zelf nieuwe risico''s binnenbrengen (bv. chemische producten, werken met open vlam, mobiele arbeidsmiddelen en hijswerktuigen). Opdrachtgever en aannemer informeren elkaar vooraf over de risico''s. Maak die informatie via een gepast onthaal bekend aan wie de werken uitvoert.', 14),
  ('00000000-0000-4000-8000-000000000001', 'C-I-15', 'I', 'Diverse', 'Werken met derden', 'Contractoren (derden) worden periodiek geëvalueerd.', 'Contractoren periodiek evalueren', 'Eventuele tekortkomingen worden gedocumenteerd, besproken en opgevolgd met corrigerende maatregelen.', 15),
  ('00000000-0000-4000-8000-000000000001', 'C-I-16', 'I', 'Diverse', 'Tijdelijke en mobiele bouwplaatsen', 'Bij bouwwerken houdt de werkgever rekening met de wetgeving rond TMB en aanstellen van een veiligheidscoördinator', 'Veiligheidscoördinatie bij bouwwerken (TMB) organiseren', 'Bij de start van bouwwerken met meerdere aannemers, stelt de werkgever verplicht een veiligheidscoördinator aan, conform de welzijnswet en TMB-wetgeving. Deze coördinator stelt een veiligheids- en gezondheidsplan (VGP) op, waarin risico’s worden geanalyseerd en preventieve maatregelen beschreven staan. Informeer alle betrokken aannemers over het plan en controleer regelmatig of de veiligheidsrichtlijnen worden nageleefd.', 16),
  ('00000000-0000-4000-8000-000000000001', 'C-I-17', 'I', 'Diverse', 'Periodieke rondgangen', 'De werkplaatsen worden regelmatig bezocht door de werkgever of de interne preventieadviseur', 'Periodieke werkplaatsbezoeken plannen en registreren', 'De werkplaatsen dienen op regelmatige basis bezocht te worden door de werkgever of de interne preventieadviseur.', 17),
  ('00000000-0000-4000-8000-000000000001', 'C-I-18', 'I', 'Diverse', 'Afzonderlijk tewerkgestelde medewerker', 'Zijn er minimumvoorschriften en preventiemaatregelen waaraan men moet voldoen om alleen tewerkgesteld te kunnen worden', 'Risicoanalyse alleenwerk opstellen', 'Het is aangewezen een risicoanalyse op te stellen m.b.t. alleen tewerkgestelde werknemers. Afgezonderd tewerkgestelde medewerkers zijn kwetsbaar doordat ze alleen aan het werk zijn. Incidenten en ongevallen blijven vaak onopgemerkt. Dit vertaalt zich in extra risico’s en dus ook bijkomende preventiemaatregelen. Vermeld deze in het werkpostinformatieblad.', 18),
  ('00000000-0000-4000-8000-000000000001', 'C-I-19', 'I', 'I.3-1', 'Psychosociale aspecten', 'Er is een risicoanalyse psychosociale aspecten opgesteld', 'Risicoanalyse psychosociale aspecten uitvoeren', 'Voer een risicoanalyse psychosociale aspecten uit. Ze geeft een beeld van de arbeidsorganisatie, de arbeidsinhoud, de arbeidsomstandigheden, de arbeidsvoorwaarden en de arbeidsverhoudingen. Neem de maatregelen op in het globaal preventieplan en het jaaractieplan.', 19),
  ('00000000-0000-4000-8000-000000000001', 'C-I-20', 'I', 'I.3-1', 'Burn-out', 'De werkgever voorziet burn-out preventie', 'Burn-outpreventie uitwerken', 'Heb in de organisatie oog voor factoren die tot stress kunnen leiden en zet er de nodige acties rond op. Start met een risicoanalyse psychosociale aspecten. Voorzie vorming en voorlichting om medewerkers veerkrachtiger te maken en bied ondersteuning wanneer medewerkers een tijd afwezig zijn door stressklachten.', 20),
  ('00000000-0000-4000-8000-000000000001', 'C-I-21', 'I', 'I.3-1', 'Interne vertrouwenspersoon / Externe preventieadviseur Psycho', 'Aanstelling interne vertrouwenspersoon (geen verplichting tot 50 WN)', 'Vertrouwenspersoon aanstellen en bekendmaken', 'Stel een vertrouwenspersoon aan en stel die beschikbaar voor alle medewerkers, als laagdrempelig aanspreekpunt voor psychosociale problemen zoals stress, werkdruk of ongewenst gedrag. De vertrouwenspersoon volgt de vereiste opleiding. Maak de rol, de bevoegdheden en de contactgegevens actief bekend binnen de organisatie.', 21),
  ('00000000-0000-4000-8000-000000000001', 'C-I-22', 'I', 'I.3-3', 'Register klachten door derden', 'Een register klachten door derden wordt gebruikt om klachten door derden te registreren en om acties te ondernemen', 'Register van feiten door derden invoeren', 'Voorzie een register van feiten waarin medewerkers hun ervaringen met geweld, pesterijen of ongewenst gedrag door derden (klanten, bezoekers ...) kunnen noteren. Het register wordt bijgehouden door de vertrouwenspersoon of, bij diens afwezigheid, door de interne preventieadviseur. Een melding kan anoniem en het register wordt vijf jaar bewaard.', 22),
  ('00000000-0000-4000-8000-000000000001', 'C-I-23', 'I', 'I.3-8', 'Procedure psychosociale aspecten', 'De procedure rond psychosociale aspecten is opgenomen in het arbeidsreglement/onthaalbrochure', 'Procedures psychosociale aspecten opnemen in arbeidsreglement/onthaal', 'Zorg voor de nodige communicatie en informatie aan de werknemers over de procedures rond psychosociale risico''s, bv. in het arbeidsreglement en de onthaalbrochure.', 23),
  ('00000000-0000-4000-8000-000000000001', 'C-I-24', 'I', 'I.3-58', 'Procedure psychosociale aspecten', 'Indien er een interne vertrouwenspersoon is aangesteld wordt hiervoor een opleiding georganiseerd.', 'Opleiding interne vertrouwenspersoon organiseren', 'Een interne vertrouwenspersoon volgt een verplichte opleiding om die rol te mogen opnemen. Plan de opleiding en bewaar het bewijs.', 24),
  ('00000000-0000-4000-8000-000000000001', 'C-I-25', 'I', 'CAO 100', 'Alcohol en drugsbeleid', 'De werkgever maakt een preventief alcohol- en drugsbeleid op dat deel uitmaakt van het gestructureerd welzijnsbeleid en neemt dit op in het arbeidsreglement', 'Preventief alcohol- en drugsbeleid opstellen', 'Werk een preventief alcohol- en drugsbeleid uit als deel van het welzijnsbeleid en neem het op in het arbeidsreglement. Het arbeidsreglement moet altijd raadpleegbaar zijn.', 25),
  ('00000000-0000-4000-8000-000000000001', 'C-I-26', 'I', 'CAO 104', 'Werkgelegenheidsplan oudere werknemers', 'De werkgever voorziet een een werkgelegenheidsplan voor oudere werknemers (+45 jaar) (enkel van toepassing > 20 werknemers)', 'Werkgelegenheidsplan oudere werknemers opstellen', 'Een onderneming met meer dan 20 werknemers stelt een werkgelegenheidsplan oudere werknemers op, om het aantal oudere werknemers te behouden of te verhogen. Dat kan jaarlijks of met meerjarenmaatregelen. Kies een of meer actiegebieden (CAO 104 geeft een niet-limitatieve lijst) en neem daaronder concrete maatregelen op. Ook maatregelen die al eerder uitgevoerd werden, mogen erin staan.', 26),
  ('00000000-0000-4000-8000-000000000001', 'C-I-27', 'I', 'I.4-3', 'Gezondheidstoezicht', 'De werkgever neemt de nodige maatregelen opdat werknemers met een veiligheidsfunctie, een functie met verhoogde waakzaamheid of een activiteit met een welbepaald risico een verplicht medisch onderzoek ondergaan.', 'Gezondheidstoezicht voor risicofuncties plannen', 'Plan in overleg met de externe dienst de verplichte medische onderzoeken voor werknemers met een veiligheidsfunctie, een functie met verhoogde waakzaamheid of een activiteit met een welbepaald risico.', 27),
  ('00000000-0000-4000-8000-000000000001', 'C-I-28', 'I', 'I.4-74 en 75', 'Gezondheidstoezicht', 'De werkgever maakt een re-integratieplan/beleid op in overleg met de werknemer, de PA-AA en, in voorkomend geval, andere personen die kunnen bijdragen tot het slagen van de re-integratie.', 'Re-integratiebeleid opstellen', 'Het is aangewezen een beleid op te zetten rond re-integratie Het doorlopen van een re-integratietraject beoogt werkgevers en werknemers te doen beseffen dat er echt wel mogelijkheden zijn voor re-integratie, en hen te helpen deze kans te grijpen.', 28),
  ('00000000-0000-4000-8000-000000000001', 'C-I-29', 'I', 'I.4-6', 'Medisch toezicht', 'De werkgever bezorgt de PA-AA jaarlijks de naamlijst van het gezondheidstoezicht', 'Naamlijst gezondheidstoezicht jaarlijks bezorgen aan de arbeidsarts', 'Bezorg de preventieadviseur-arbeidsarts jaarlijks de naamlijst van de werknemers onderworpen aan het gezondheidstoezicht, met de veiligheidsfuncties waar van toepassing. Houd daarvoor een actuele lijst van de risicoposten bij.', 29),
  ('00000000-0000-4000-8000-000000000001', 'C-I-30', 'I', 'I.5-3', 'EHBO', 'De werkgever heeft procedures uitgewerkt i.v.m. de eerste hulp', 'EHBO-procedures uitwerken', 'Om te weten welke EHBO-middelen en EHBO-procedures je binnen je onderneming moet voorzien, maak je eerst een analyse van de risicovolle activiteiten, alsook van de incidenten of ongevallen die gebeurd zijn in het verleden.', 30),
  ('00000000-0000-4000-8000-000000000001', 'C-I-31', 'I', 'I.5-3', 'EHBO', 'Inventariseren van de EHBO-producten (en locaties)', 'EHBO-producten en locaties inventariseren', 'Een periodieke inventarisatie van de EHBO-producten en hun locaties wordt uitgevoerd om te garanderen dat alle benodigdheden volledig en up-to-date zijn. Hierbij wordt gecontroleerd op de aanwezigheid, houdbaarheid en bruikbaarheid van materialen. Eventuele tekorten worden direct aangevuld. Van deze inventarisatie wordt een document opgesteld, waarin de actuele status en locaties van de EHBO-kits worden vastgelegd en duidelijk gecommuniceerd binnen de organisatie.', 31),
  ('00000000-0000-4000-8000-000000000001', 'C-I-32', 'I', 'I.5-4', 'EHBO', 'Up-to date houden van de EHBO-producten. (periodiek controleren van de inhoud/werking)', 'EHBO-producten periodiek controleren', 'Een periodieke inventarisatie van de EHBO-producten en hun locaties wordt uitgevoerd om te garanderen dat alle benodigdheden volledig en up-to-date zijn. Hierbij wordt gecontroleerd op de aanwezigheid, houdbaarheid en bruikbaarheid van materialen. Eventuele tekorten worden direct aangevuld. Van deze inventarisatie wordt een document opgesteld, waarin de actuele status en locaties van de EHBO-kits worden vastgelegd en duidelijk gecommuniceerd binnen de organisatie.', 32),
  ('00000000-0000-4000-8000-000000000001', 'C-I-33', 'I', 'I.5-6', 'EHBO', 'Er is een logboek waarin de verzorgingen worden bijgehouden', 'EHBO-register (verzorgingen) bijhouden', 'Registreer elke verzorging in een EHBO-register. De incidenten en ongevallen daarin leveren belangrijke informatie op om het veiligheids- en gezondheidsbeleid bij te sturen. Houd ook een overzicht van de incidenten bij.', 33),
  ('00000000-0000-4000-8000-000000000001', 'C-I-34', 'I', 'I.5-9', 'EHBO', 'Er wordt een jaarlijkse bijscholing georganiseerd, of tweejaarlijks mits afwijking toegestaan door PA-AA (Risicoanalyse).', 'Bijscholing hulpverleners organiseren', 'Zorg voor voldoende hulpverleners met een opleidingsniveau dat past bij de grootte van het bedrijf en de aard van de risico''s, en plan hun bijscholing. In ondernemingen met minder dan 20 werknemers duidt de werkgever een of meer werknemers aan die de nodige informatie kregen om de verbanddoos te gebruiken en de hulpdiensten te verwittigen; een initiatiecursus eerste zorgen is dan aangeraden.', 34),
  ('00000000-0000-4000-8000-000000000001', 'C-I-35', 'I', 'I.6-3', 'Arbeidsongevallen', 'Zeer ernstige arbeidsongevallen, dit zijn de dodelijke arbeidsongevallen en de ernstige arbeidsongevallen met (vermoedelijke) blijvende invaliditeit, worden onmiddellijk gemeld aan de bevoegde arbeidsinspectie.', 'Procedure (zeer) ernstige arbeidsongevallen opstellen', 'Werk een procedure uit die beschrijft welke stappen je zet na een (ernstig) arbeidsongeval: melding aan de arbeidsinspectie waar nodig, contact met de arbeidsongevallenverzekeraar en de externe dienst. Laat elk arbeidsongeval onderzoeken en neem maatregelen zodat het zich niet herhaalt.', 35),
  ('00000000-0000-4000-8000-000000000001', 'C-I-36', 'I', 'I.6-4', 'Arbeidsongevallen', 'De werkgever onderzoekt elk arbeidsongeval dat zich voordoet op de werkvloer', 'Arbeidsongevallen en incidenten onderzoeken en opvolgen', 'Stimuleer werknemers om onveilige situaties en incidenten te melden. De leidinggevende zoekt samen met de preventieadviseur of de werkgever naar een oplossing. Houd een overzicht van de incidenten en ongevallen bij en volg de maatregelen op.', 36),
  ('00000000-0000-4000-8000-000000000001', 'C-I-37', 'I', 'I.6-12', 'Arbeidsongevallen', 'De werkgever bezorgt de EDPB, voor elk ongeval met meer dan vier dagen werkongeschiktheid, een ongevallensteekkaart', 'Ongevallensteekkaarten tijdig bezorgen aan de EDPBW', 'Werk een procedure uit die beschrijft welke stappen je zet na een arbeidsongeval. Bezorg voor elk ongeval met meer dan vier dagen werkongeschiktheid een ongevallensteekkaart aan de externe dienst, onderzoek het ongeval en neem maatregelen zodat het zich niet herhaalt.', 37),
  ('00000000-0000-4000-8000-000000000001', 'C-II-01', 'II', 'II.1-3', 'Interne preventiedienst', 'Elke organisatie moet formeel een preventieadviseur aanduiden. Indien minder dan 20 medewerkers mag de zaakvoerder dit op zich nemen. Vanaf 20 medewerkers dient er binnen de organisatie een medewerker aangeduid te worden.', 'Interne preventieadviseur aanduiden en laten opleiden', 'Duid formeel een interne preventieadviseur aan. Die speelt een cruciale rol in de veiligheid en gezondheid op de werkvloer en volgt een opleiding die past bij de grootte van de onderneming en de specifieke risico''s van de sector. Leg de aanduiding en de opleiding vast.', 101),
  ('00000000-0000-4000-8000-000000000001', 'C-II-02', 'II', 'II.1-3', 'Interne preventiedienst', 'Werkt de IDPB samen met de EDPB telkens op de EDPB beroep wordt gedaan (externe deskundigen ingeschakeld worden voor gespecialiseerde deskundigheden : ergonomie - arbeidshygiëne)?', 'Samenwerking interne en externe dienst afspreken', 'Spreek met de externe dienst af hoe de interne dienst samenwerkt met de externe preventieadviseurs en deskundigen (bv. ergonomie, arbeidshygiëne) wanneer daar een beroep op gedaan wordt.', 102),
  ('00000000-0000-4000-8000-000000000001', 'C-II-03', 'II', 'II.1-4', 'Interne preventiedienst', 'De interne preventieadviseur dient te rapporteren aan de directie. Dit moet aantoonbaar zijn via een organogram', 'Rapportering preventieadviseur aan directie vastleggen in organogram', 'De interne preventieadviseur rapporteert rechtstreeks aan de directie, en dit rapportagekanaal wordt duidelijk vastgelegd en gecommuniceerd binnen de organisatie. De rapportagelijn wordt aantoonbaar gemaakt via een organogram, waarin de rol van de preventieadviseur en de hiërarchische relatie met de directie expliciet worden weergegeven', 103),
  ('00000000-0000-4000-8000-000000000001', 'C-II-04', 'II', 'II.1-6', 'Interne preventiedienst', 'Op basis van de grootte van de organisatie dient de preventiedienst kwartaal of maandverslagen van de IDPBW op te stellen', 'Maand- of kwartaalverslagen van de interne dienst opmaken', 'Kwartaalverslag van de werking en acties van de IDPBW opmaken', 104),
  ('00000000-0000-4000-8000-000000000001', 'C-II-05', 'II', 'II.1-7', 'Interne preventiedienst', 'Elke organisatie dient samen met de externe dienst een identificatiedocument op te stellen met aanduiding van de interne/externe preventiedienst, de arbeidsarts,… De tijdsbesteding en middelen van de preventieadviseur dienen vermeld te worden alsook de verdeling van de taken tussen de interne en de externe preventiedienst', 'Identificatiedocument interne dienst PBW opstellen', 'Stel samen met de externe dienst het identificatiedocument van de interne dienst op, met de aanduiding van de interne en externe dienst, de arbeidsarts, de tijdsbesteding en middelen van de preventieadviseur en de taakverdeling tussen de interne en de externe dienst.', 105),
  ('00000000-0000-4000-8000-000000000001', 'C-II-06', 'II', 'II.3-2', 'Externe preventiedienst', 'De werkgever is aangesloten bij een externe dienst preventie en bescherming op het werk', 'Aansluiten bij een externe dienst PBW', 'Sluit aan bij een erkende externe dienst voor preventie en bescherming op het werk en bewaar het bewijs van aansluiting.', 106),
  ('00000000-0000-4000-8000-000000000001', 'C-II-07', 'II', 'II.3-16', 'Externe preventiedienst', 'De externe dienst houdt een inventaris van de bij de werkgever uitgevoerde prestaties online beschikbaar.', 'Inventaris prestaties externe dienst opvolgen', 'Vraag bij de externe dienst de inventaris van de uitgevoerde prestaties op en volg die periodiek op.', 107),
  ('00000000-0000-4000-8000-000000000001', 'C-II-08', 'II', 'II.3-16', 'Externe preventiedienst', 'Jaarlijkse dient de preventieadviseur-arbeidsarts of bedrijfsbezoeker een rondgang te doen bij de organisatie. De jaarlijkse periode kan verlengt worden op basis van de risico''s.', 'Jaarlijks bedrijfsbezoek arbeidsarts/bedrijfsbezoeker plannen', 'Plan het (jaarlijkse) bedrijfsbezoek van de preventieadviseur-arbeidsarts of bedrijfsbezoeker en bewaar het verslag. Ga na of de periodiciteit op basis van de risico''s mag verlengd worden.', 108),
  ('00000000-0000-4000-8000-000000000001', 'C-II-09', 'II', 'II.7-14', 'Comité Preventie en Bescherming op het Werk', 'Vanaf 50 medewerkers dient de organisatie sociale verkiezingen te organiseren en een CPBW in te richten', 'Comité PBW oprichten (vanaf 50 werknemers)', 'Een onderneming met 50 of meer werknemers richt een Comité voor Preventie en Bescherming op het Werk op, na sociale verkiezingen. Het comité is een paritair overlegorgaan dat onder meer advies geeft over het dynamisch risicobeheerssysteem, het globaal preventieplan en het jaaractieplan. Zonder comité worden zijn opdrachten uitgeoefend door de vakbondsafvaardiging.', 109),
  ('00000000-0000-4000-8000-000000000001', 'C-II-10', 'II', 'II.7-31', 'Comité Preventie en Bescherming op het Werk', 'De werkgever stelt een huishoudelijk reglement op aangaande het CPBW', 'Huishoudelijk reglement comité PBW opstellen', 'De werkgever stelt een huishoudelijk reglement op met betrekking tot het Comité voor Preventie en Bescherming op het Werk (CPBW). Dit reglement bevat de werkwijze, verantwoordelijkheden, en procedures binnen het CPBW, en wordt tijdig gecommuniceerd naar alle medewerkers. Het reglement wordt jaarlijks herzien en aangepast indien nodig, om de naleving van de welzijnswet te waarborgen.', 110),
  ('00000000-0000-4000-8000-000000000001', 'C-II-11', 'II', 'II.8-1', 'Rechtstreekse participatie', 'Indien er geen CPBW, noch een syndicale afvaardiging is, raadpleegt de werkgever rechtstreeks zijn werknemers via een rechtstreekse participatie: 1° een register waarin de werknemers volledig discreet hun voorstellen, opmerkingen of advies kunnen optekenen; 2° een uithangbord waarop berichten kunnen worden aangebracht of een ander geschikt communicatiemiddel waarmee alle werknemers kunnen worden bereikt, zoals elektronische post.', 'Rechtstreekse participatie werknemers organiseren', 'Zonder comité en zonder vakbondsafvaardiging worden de werknemers rechtstreeks betrokken bij het welzijnsbeleid: via een register waarin ze discreet voorstellen en opmerkingen kunnen noteren, een uithangbord of een ander communicatiemiddel dat alle werknemers bereikt (bv. e-mail), aangevuld met overlegmomenten of een ideeënbus.', 111),
  ('00000000-0000-4000-8000-000000000001', 'C-III-01', 'III', 'III.1-2', 'Basiseisen betreffende arbeidsplaatsen', 'Is er een algemene risicoanalyse i.v.m. de arbeidsplaatsen?', 'Algemene risicoanalyse arbeidsplaatsen opstellen', 'Voer risicoanalyses uit op drie niveaus (organisatie, werkpost, individu) en pas ze aan na belangrijke wijzigingen, incidenten en ongevallen. Houd de algemene risicoanalyse en de werkpostfiches actueel.', 201),
  ('00000000-0000-4000-8000-000000000001', 'C-III-02', 'III', 'III.1-18, 21 tot 25', 'Basiseisen betreffende arbeidsplaatsen', 'De werkgever stelt een intern verkeersplan op met een duidelijke scheiding van voetgangersverkeer en gemotoriseerd transport.', 'Intern verkeersplan opstellen', 'Stel een intern verkeersplan op met een duidelijke scheiding tussen voetgangers en gemotoriseerd verkeer: verkeersroutes, borden, markeringen en andere maatregelen. Evalueer het plan periodiek en informeer alle medewerkers over de verkeersregels op het terrein.', 202),
  ('00000000-0000-4000-8000-000000000001', 'C-III-03', 'III', 'III.2-3 tot 4', 'Elektrische installaties', 'De werkgever voert een risicoanalyse uit van elke elektrische installatie waarvan hij de houder is.', 'Risicoanalyse elektrische installaties uitvoeren', 'Voer een risicoanalyse uit van elke elektrische installatie waarvan de werkgever de houder is: elektrische schokken, brandrisico en storingen. Neem op basis daarvan preventieve en corrigerende maatregelen, documenteer de resultaten en herzie ze periodiek.', 203),
  ('00000000-0000-4000-8000-000000000001', 'C-III-04', 'III', 'III.2-18', 'Elektrische installaties', 'De werkgever treft de nodige maatregelen opdat alleen werknemers die daartoe de nodige bekwaamheid bezitten, belast worden met het gebruik van, de uitbating van en de werkzaamheden aan elektrische installaties of delen ervan die een risico van elektriciteit kunnen opleveren (opleiding BA4 - BA5)', 'Bekwaamheid BA4/BA5 bepalen en opleiden', 'Bepaal per werknemer die aan of in de buurt van elektrische installaties werkt de bekwaamheidscode (BA4 of BA5), op basis van zijn kennis en de installaties waaraan hij werkt. Voorzie de nodige opleiding en leg de bevoegdheid schriftelijk vast.', 204),
  ('00000000-0000-4000-8000-000000000001', 'C-III-05', 'III', 'III.3-3', 'Brandpreventie op de arbeidsplaats', 'De werkgever stelt een risicoanalyse op i.v.m. het brandrisico', 'Risicoanalyse brand opstellen', 'Stel een risicoanalyse brand op: brandbronnen, brandbare materialen en de doeltreffendheid van de beschermingsmaatregelen. Neem op basis daarvan maatregelen (detectie, blusmiddelen, evacuatieoefeningen), documenteer de analyse en evalueer ze periodiek.', 205),
  ('00000000-0000-4000-8000-000000000001', 'C-III-06', 'III', 'III.3-7', 'Brandpreventie op de arbeidsplaats', 'De werkgever richt een brandbestrijdingsdienst op.', 'Brandbestrijdingsdienst oprichten en opleiden', 'Richt een brandbestrijdingsdienst op en zorg dat de leden jaarlijks een opleiding of bijscholing krijgen, bv. een instructie brandbestrijding met kleine blusmiddelen.', 206),
  ('00000000-0000-4000-8000-000000000001', 'C-III-07', 'III', 'III.3-13', 'Brandpreventie op de arbeidsplaats', 'De werkgever hangt aan de ingang van het gebouw en per niveau een evacuatieplan op.', 'Evacuatieplannen per niveau uithangen', 'Hang aan de ingang van het gebouw en op elk niveau een evacuatieplan op. Met duidelijke signalisatie en evacuatieplannen op strategische plaatsen weten werknemers en derden langs welke weg ze het gebouw verlaten bij brand of een andere noodsituatie.', 207),
  ('00000000-0000-4000-8000-000000000001', 'C-III-08', 'III', 'III.3-17', 'Brandpreventie op de arbeidsplaats', 'De niet-automatische beschermingsmiddelen tegen brand moeten geplaatst worden op plaatsen die zichtbaar zijn en worden duidelijk gesignaleerd.', 'Blusmiddelen zichtbaar plaatsen, signaleren en laten keuren', 'Het is aangewezen voldoende blusmiddelen te voorzien. Deze interventiemiddelen moeten goed zichtbaar, bereikbaar en vastgemaakt zijn aan de muur. Ze moeten aangeduid zijn met de reglementaire pictogrammen. De blusmiddelen moeten periodiek gekeurd worden, daarvoor kan je een beroep doen op de leverancier of een erkend organisme.', 208),
  ('00000000-0000-4000-8000-000000000001', 'C-III-09', 'III', 'III.3-21', 'Brandpreventie op de arbeidsplaats', 'De werkgever stelt een interventiedossier op', 'Interventiedossier opstellen', 'Stel een interventiedossier op met alle informatie om bij een noodsituatie efficiënt te handelen: plattegronden, nooduitgangen, blusmiddelen, EHBO-kits en contactpersonen. Stel het ter beschikking van de hulpdiensten, werk het regelmatig bij en maak het bekend binnen de organisatie.', 209),
  ('00000000-0000-4000-8000-000000000001', 'C-III-10', 'III', 'III.3-25 en 26', 'Brandpreventie op de arbeidsplaats', 'De werkgever geeft aan de werknemers de nodige informatie en opleiding betreffende de preventiemaatregelen, ten laatste op de dag van indiensttreding van de werknemer.', 'Brandpreventie-informatie geven bij indiensttreding', 'Zorg dat alle werknemers uiterlijk op hun eerste werkdag de nodige informatie en opleiding krijgen over de preventiemaatregelen: veiligheidsprocedures, noodplannen, het gebruik van PBM en de specifieke risico''s van hun functie. Documenteer dit en herhaal het periodiek; het kan opgenomen worden in de onthaalbrochure.', 210),
  ('00000000-0000-4000-8000-000000000001', 'C-III-11', 'III', 'III.4-2', 'Ruimten met risico’s voor een explosieve atmosfeer', 'De werkgever identificeert de ruimten die mogelijk een explosieve atmosfeer hebben en treft de nodige maatregelen', 'Explosieveiligheidsdocument opstellen', 'Breng alle ruimten in kaart waar een explosieve atmosfeer kan ontstaan. Leg de risicobeoordeling, de zone-indeling en de preventieve maatregelen vast in een explosieveiligheidsdocument.', 211),
  ('00000000-0000-4000-8000-000000000001', 'C-III-12', 'III', 'III.5-6', 'Opslagplaatsen voor ontvlambare vloeistoffen', 'Het opslaan van zeer licht ontvlambare, van licht ontvlambare en ontvlambare vloeistoffen in verplaatsbare recipiënten mag enkel geschieden op plaatsen daartoe bestemd: 1° open opslagplaatsen; 2° in gesloten opslagplaatsen; 3° in veiligheidskasten. Het is verboden deze opslagplaatsen aan te leggen in kelderverdiepingen.', 'Opslag ontvlambare vloeistoffen in orde brengen', 'Zorg dat zeer licht ontvlambare, licht ontvlambare en ontvlambare vloeistoffen in verplaatsbare recipiënten enkel opgeslagen worden in open of gesloten opslagplaatsen of in veiligheidskasten, en nooit in kelderverdiepingen. Controleer dit regelmatig en informeer de medewerkers over de voorschriften.', 212),
  ('00000000-0000-4000-8000-000000000001', 'C-III-13', 'III', 'III.6-3', 'Veiligheids- en gezondheidssignalering op het werk', 'De werknemers krijgen een opleiding betreffende veiligheids- en gezondheidssignalering.', 'Opleiding veiligheidssignalering geven', 'De werkgever organiseert een opleiding voor werknemers over veiligheids- en gezondheidssignalering. Tijdens deze opleiding worden medewerkers geïnformeerd over de betekenis en het correct interpreteren van signalen zoals waarschuwingsborden, verbodstekens, nooduitgangen en andere visuele of auditieve signaleringen. De opleiding wordt gegeven bij indiensttreding en periodiek herhaald, en de deelname wordt gedocumenteerd om naleving te garanderen.', 213),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-01', 'IV', 'IV.2-1', 'Bepalingen van toepassing op alle arbeidsmiddelen', 'Is er een inventaris van alle arbeidsmiddelen opgemaakt?', 'Inventaris arbeidsmiddelen opstellen', 'Maak een inventaris van alle arbeidsmiddelen (machines, toestellen, installaties, gereedschappen) en van de persoonlijke en collectieve beschermingsmiddelen.', 301),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-02', 'IV', 'IV.2-2', 'Bepalingen van toepassing op alle arbeidsmiddelen', 'Is er Inventaris van alle wettelijk te keuren items (hijsmiddelen, elektriciteit, airco, brandbestrijdingsmiddelen, verwarming,….)', 'Inventaris keuringsplichtige installaties opstellen', 'Het is aangewezen een inventaris op te stellen van de nodige keuringen die dienen te gebeuren. 
Deze keuring is aangewezen voor tijdige opsporing van slijtage, veroudering of verslechtering en dient periodiek plaats te vinden.
(Bv. laagspanning, hoogspanning, brandblussers, hijsmiddelen, harnassen..)', 302),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-03', 'IV', 'IV.2-8', 'Bepalingen van toepassing op alle arbeidsmiddelen', 'Is er voor elk arbeidsmiddel een verslag voor indienststelling opgesteld?', 'Verslag van indienststelling per arbeidsmiddel opstellen', 'Stel voor elk arbeidsmiddel een verslag van indienststelling op vóór het in gebruik genomen wordt, met de risicoanalyse, de technische controles en de controle op conformiteit. Bewaar het verslag en houd het beschikbaar voor controle.', 303),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-04', 'IV', 'IV.2-5', 'Bepalingen van toepassing op alle arbeidsmiddelen', 'Zijn er voor alle arbeidsmiddelen schriftelijke instructies voorhanden?', 'Schriftelijke veiligheidsinstructies per arbeidsmiddel voorzien', 'Voorzie voor alle machines een handleiding en veiligheidsinstructies in de taal van de gebruikers, zodat ze weten hoe ze veilig omgaan met de restrisico''s. Een veiligheidsinstructiekaart aan de machine helpt daarbij.', 304),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-05', 'IV', 'IV.5-1', 'Arbeidsmiddelen voor tijdelijke werkzaamheden op hoogte', 'De werkgever voorziet aangepaste arbeidsmiddelen voor het tijdelijke werkzaamheden op hoogte', 'Aangepaste arbeidsmiddelen voor werken op hoogte voorzien', 'Werkzaamheden op hoogte mogen enkel na een voorafgaande analyse van de risico''s en de nodige preventiemaatregelen. Voorzie aangepaste arbeidsmiddelen, documenteer de risicoanalyse en zorg voor een gepaste opleiding van de betrokken werknemers.', 305),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-06', 'IV', 'IV.5-2', 'Arbeidsmiddelen voor tijdelijke werkzaamheden op hoogte', 'De werkgever treft of voorziet de nodige maatregelen (collectieve en persoonlijke) tegen valgevaar.', 'Maatregelen tegen valgevaar nemen', 'Neem collectieve en, waar nodig, persoonlijke maatregelen tegen valgevaar. Documenteer de risicoanalyse en zorg voor een gepaste opleiding van de betrokken werknemers.', 306),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-07', 'IV', 'IV.5-14', 'Arbeidsmiddelen voor tijdelijke werkzaamheden op hoogte', 'De werkgever organiseert een adequate opleiding voor de werknemers die werkzaamheden op hoogte uitvoeren', 'Opleiding werken op hoogte organiseren', 'Organiseer een gepaste opleiding voor de werknemers die werkzaamheden op hoogte uitvoeren en registreer de deelname.', 307),
  ('00000000-0000-4000-8000-000000000001', 'C-IV-08', 'IV', 'Diverse', 'Keuringen en controles', 'Laten uitvoeren van alle wettelijke keuringen door een EDTC + bewaken van de periodiciteit van keuringen', 'Wettelijke keuringen en periodieke controles opvolgen', 'Laat alle wettelijke keuringen uitvoeren door een erkend organisme en bewaak de periodiciteit. Voorzie daarnaast een periodieke controle van bv. ladders, trapladders, noodverlichting en elektrische poorten, met een controlelijst.', 308),
  ('00000000-0000-4000-8000-000000000001', 'C-V-01', 'V', 'V.1-1', 'Thermische omgevingsfactoren', 'De werkgever voert een risicoanalyse uit van de thermische omgevingsfactoren van technologische of klimatologische aard die aanwezig zijn op de arbeidsplaats.', 'Risicoanalyse thermische omgevingsfactoren uitvoeren', 'Evalueer de klimaatomstandigheden (temperatuur, luchtvochtigheid, tocht) en laat indien nodig metingen uitvoeren. Houd rekening met de fysieke belasting en de kledij. Stel een plan op met maatregelen zoals koude of warme dranken, aangepaste werkkledij en een kortere blootstellingsduur.', 401),
  ('00000000-0000-4000-8000-000000000001', 'C-V-02', 'V', 'V.2-6', 'Lawaai', 'De werkgever onderzoekt of de werknemers worden of kunnen worden blootgesteld aan risico''s verbonden aan lawaai?', 'Risicoanalyse lawaai uitvoeren', 'Langdurige blootstelling aan lawaai leidt tot gehoorschade. Voer een risicoanalyse geluid uit en stel een actieplan op met de nodige maatregelen. Laat indien nodig metingen uitvoeren. Ondersteuning door een deskundige arbeidshygiëne (bv. van de externe dienst) is mogelijk.', 402),
  ('00000000-0000-4000-8000-000000000001', 'C-V-03', 'V', 'V.2-15', 'Lawaai', 'De werkgever voorziet duidelijke indicatie van plaatsen waar de bovenste actiewaarden overschreden worden - indien mogelijk en nodig: zones afgebakend en toegang beperkt.', 'Zones met overschrijding geluidsactiewaarden signaleren', 'Voorzie signalisatie op plaatsen waar het dragen van gehoorbescherming aangewezen of verplicht is.', 403),
  ('00000000-0000-4000-8000-000000000001', 'C-V-04', 'V', 'V.3-5 en 6', 'Trillingen', 'Indien zich mechanische trillingen tijdens het werk voordoen of kunnen voordoen beoordeelt en, indien nodig, meet de werkgever de blootstelling van de werknemers aan deze mechanische trillingen.', 'Risicoanalyse trillingen uitvoeren', 'Maak een risicoanalyse van hand-armtrillingen en lichaamstrillingen, laat indien nodig metingen uitvoeren en neem gepaste maatregelen.', 404),
  ('00000000-0000-4000-8000-000000000001', 'C-V-05', 'V', 'V.5-3', 'Ioniserende stralingen', 'De werkgever neemt de nodige maatregelen opdat de werknemers die beroepshalve aan ioniserende straling worden of kunnen worden blootgesteld en die zijn gedefinieerd en ingedeeld in categorieën in het algemeen reglement ioniserende stralingen, verplicht onderworpen worden aan het gezondheidstoezicht', 'Maatregelen ioniserende straling en gezondheidstoezicht', 'Voer een risicoanalyse ioniserende straling uit en voorzie de nodige maatregelen om de blootgestelde werknemers correct te beschermen. Laat indien nodig metingen uitvoeren. Daarvoor kan je een beroep doen op een deskundige arbeidshygiëne.', 405),
  ('00000000-0000-4000-8000-000000000001', 'C-V-06', 'V', 'V.6-5', 'Kunstmatige optische straling', 'De werkgever beoordeelt en, indien nodig, meet en/of berekent de niveaus van de optische straling waaraan de werknemers waarschijnlijk zullen worden blootgesteld, zodat de nodige maatregelen kunnen worden bepaald en uitgevoerd om de blootstelling tot de toepasselijke grenzen te beperken.', 'Risicoanalyse kunstmatige optische straling uitvoeren', 'Voer een risicoanalyse niet-ioniserende straling uit en voorzie de nodige maatregelen om de blootgestelde werknemers correct te beschermen. Laat indien nodig metingen uitvoeren. Daarvoor kan je een beroep doen op een deskundige arbeidshygiëne.', 406),
  ('00000000-0000-4000-8000-000000000001', 'C-V-07', 'V', 'V.7-6', 'Elektromagnetische velden', 'De werkgever zorgt ervoor dat de blootstelling van werknemers aan elektromagnetische velden beperkt blijft tot de grenswaarden voor blootstelling (GWB) voor effecten op de gezondheid en de GWB voor effecten op de zintuigen', 'Risicoanalyse elektromagnetische velden uitvoeren', 'Voer een risicoanalyse elektromagnetische velden uit, houd hierbij rekening met werknemers met bijzondere risico''s (zwangerschap, medische implantaten...) en voorzie de nodige maatregelen om de blootgestelde werknemers correct te beschermen. Laat indien nodig metingen uitvoeren. Daarvoor kan je een beroep doen op een deskundige arbeidshygiëne.', 407),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-01', 'VI', 'VI.1-7 en 8', 'Chemische agentia', 'Er is een schriftelijke inventaris en risicoanalyse aanwezig (inclusief veiligheidsinformatiebladen) van de gebruikte chemische agentia en werkzaamheden, indien nodig rekening houdend met de resultaten van het gezondheidstoezicht.', 'Inventaris en risicoanalyse chemische agentia opstellen', 'Stel een inventaris op van alle aanwezige chemische producten, met hun veiligheidsinformatiebladen, en maak een risicoanalyse van de werkzaamheden.', 501),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-02', 'VI', 'VI.1-12 en 15', 'Chemische agentia', 'De werkgever voorziet in de nodige beschermingsmiddelen (collectief en persoonlijk) zodat de werknemers veilig met chemische agentia kunnen werken.', 'Beschermingsmiddelen voor werken met chemische agentia voorzien', 'Zorg dat duidelijk is welke PBM gedragen moeten worden en sensibiliseer de werknemers over de noodzaak van het consequent dragen ervan.', 502),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-03', 'VI', 'VI.1-26', 'Chemische agentia', 'De werkgever voorziet opleiding omtrent werken met chemische agentia voor alle betrokken werknemers.', 'Opleiding werken met chemische agentia organiseren', 'Leid de werknemers op over de risico''s van gevaarlijke producten. Het begrijpen van de informatie op het etiket (pictogrammen, H-zinnen ...) en de veiligheidsinformatiebladen is daarbij essentieel.', 503),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-04', 'VI', 'VI.2-3', 'Chemische, kankerverwekkende, mutagene en reprotoxische agentia en agentia met hormoonontregelende eigenschappen', 'Indien er gewerkt wordt met kankerverwekkende, mutagene, reprotoxische of hormoonontregelende agentia, wordt de risicoanalyse minstens eenmaal per jaar herzien, alsook bij iedere wijziging van de omstandigheden die van invloed kan zijn op de blootstelling van de werknemers.', 'Risicoanalyse kankerverwekkende agentia jaarlijks herzien', 'Voorzie gepaste preventiemaatregelen (eerst collectieve, dan persoonlijke) voor werkzaamheden met mogelijke blootstelling aan kankerverwekkende stoffen (bv. kwartsstof, lasrook, houtstof, dieselmotoremissies) en voorzie een gepaste opleiding.', 504),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-05', 'VI', 'VI.3-4', 'Asbest', 'De werkgever maakt een inventaris op van al het asbest en alle asbesthoudend materiaal in alle delen van de gebouwen (met inbegrip van de eventuele gemeenschappelijke delen), en in de arbeidsmiddelen en beschermingsmiddelen op de arbeidsplaats. Let op: dit is niet hetzelfde als een asbestattest dat verplicht bij verkoop van een toegankelijke constructie die gebouwd is vóór 2001.', 'Asbestinventaris en beheersplan laten opmaken', 'Laat een asbestinventaris en een beheersplan opmaken voor alle delen van de gebouwen (ook gemeenschappelijke delen), de arbeidsmiddelen en de beschermingsmiddelen op de arbeidsplaats. Ondersteuning door een deskundige in arbeidshygiëne is mogelijk.', 505),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-06', 'VI', 'VI.3-4', 'Asbest', 'Deze inventaris wordt jaarlijks geactualiseerd, alsook na elke gebeurtenis of actie die aanleiding geeft tot een verandering in de toestand van het aanwezige asbesthoudend materiaal, na verwijdering van asbesthoudend materiaal, en na detectie van asbesthoudend materiaal dat niet in de inventaris is vermeld.', 'Asbestinventaris jaarlijks actualiseren', 'Actualiseer de asbestinventaris jaarlijks en na elke gebeurtenis die de toestand van het asbesthoudend materiaal verandert, na verwijdering en na de vondst van asbesthoudend materiaal dat niet in de inventaris staat. Ondersteuning door een deskundige arbeidshygiëne (bv. van de externe dienst) is mogelijk.', 506),
  ('00000000-0000-4000-8000-000000000001', 'C-VI-07', 'VI', 'VI.3-9', 'Asbest', 'Derden die asbestrisicowerken uitvoeren krijgen inzage in de inventaris met risico''s.', 'Asbestinventaris ter inzage geven aan derden', 'Zorg dat aan alle vereisten wordt voldaan bij werkzaamheden met asbest (denk aan gezondheidstoezicht, opleiding, werkplan, melding, register…). Ondersteuning door een deskundige arbeidshygiëne (bv. van de externe dienst) is mogelijk.', 507),
  ('00000000-0000-4000-8000-000000000001', 'C-VII-01', 'VII', 'VII.1-3 en 1-4', 'Biologische agentia', 'De werkgever stelt een risicoanalyse op i.v.m. biologische agentia', 'Risicoanalyse biologische agentia uitvoeren', 'Voer een risicoanalyse uit. Ondersteuning door een deskundige arbeidshygiëne (bv. van de externe dienst) is mogelijk.', 601),
  ('00000000-0000-4000-8000-000000000001', 'C-VII-02', 'VII', NULL, 'Biologische agentia', 'De werkgever stelt een legionellabeheersplan op (denk aan douches, sproeikoppen, koeltorens, luchtbevochtigers, hogedrukreinigers ...) en neemt de nodige maatregelen.', 'Legionellabeheersplan opstellen', 'Voer een risicoanalyse legionella uit. Voor installaties met een hoog risico (douches, sproeikoppen, koeltorens, luchtbevochtigers, hogedrukreinigers ...) is een beheersplan met de nodige maatregelen aangewezen.', 602),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-01', 'VIII', 'VIII.1-1', 'Algemene bepalingen', 'De werkgever voert een risicoanalyse uit van de musculoskeletale risico''s op het werk, waarbij hij inzonderheid rekening houdt met de volgende biomechanische risicofactoren: repetitieve bewegingen, langdurige statische houdingen, ongunstige werkhoudingen, het hanteren van zware lasten, en fysieke belasting door trekkende of duwende bewegingen', 'Risicoanalyse musculoskeletale risico''s uitvoeren', 'Voer een risicoanalyse uit om de musculoskeletale risico''s te identificeren en te evalueren, met aandacht voor repetitieve bewegingen, statische en ongunstige houdingen, zware lasten en trek- en duwbewegingen. Analyseer de taken, voorzie hulpmiddelen en geef informatie en opleiding aan de medewerkers.', 701),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-02', 'VIII', 'VIII.2-3', 'Beeldschermen', 'De werkgever voert, minstens om de vijf jaar, een risicoanalyse uit op het niveau van elke groep van beeldschermwerkposten en op het niveau van het individu om de risico’s inzake welzijn te evalueren die voor de werknemers voortvloeien uit het werken met een beeldscherm.', 'Risicoanalyse beeldschermwerk uitvoeren', 'Breng de risico''s van beeldschermwerk in kaart op het niveau van de werkposten en van het individu, minstens om de vijf jaar. Licht de medewerkers in over een goede opstelling van hun werkplek.', 702),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-03', 'VIII', 'VIII.3-2', 'Manueel hanteren van lasten', 'De werkgever wiens werknemers kunnen belast worden met het manueel hanteren van lasten is er toe gehouden een risicoanalyse uit te voeren.', 'Risicoanalyse manueel hanteren van lasten uitvoeren', 'Analyseer de taken met manueel hanteren van lasten en breng de risico''s in kaart. Voorzie hulpmiddelen, informatie en opleiding aan de medewerkers.', 703),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-04', 'VIII', 'VIII.3-3', 'Manueel hanteren van lasten', 'De werkgever neemt organisatorische maatregelen om te voorkomen dat de werknemers lasten manueel moeten hanteren.', 'Organisatorische maatregelen tegen manueel hanteren nemen', 'Analyseer de taken en neem organisatorische maatregelen of voorzie hulpmiddelen, zodat werknemers zo weinig mogelijk lasten manueel moeten hanteren.', 704),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-05', 'VIII', 'VIII.3-7', 'Manueel hanteren van lasten', 'De werknemers krijgen een adequate opleiding en nauwkeurige inlichtingen over de manier waarop lasten gehanteerd moeten worden.', 'Opleiding manueel hanteren van lasten geven', 'Geef de medewerkers die blootgesteld zijn aan dit risico een opleiding over het manueel hanteren van lasten, bv. via een toolbox, en registreer de deelname.', 705),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-06', 'VIII', 'VIII.4-1', 'Werkzitplaatsen en rustzitplaatsen', 'De werkgever is ertoe gehouden voor elke activiteit die staande wordt verricht, een risicoanalyse uit te voeren.', 'Risicoanalyse staand werk uitvoeren', 'Breng de duur van staand werk in kaart en neem gepaste maatregelen of voorzie hulpmiddelen.', 706),
  ('00000000-0000-4000-8000-000000000001', 'C-VIII-07', 'VIII', 'VIII.4-1', 'Werkzitplaatsen en rustzitplaatsen', 'De werkgever neemt de nodige maatregelen om ervoor te zorgen dat elke betrokken werknemer over een rustzitplaats beschikt waarop hij bij tussenpozen of na bepaalde tijdruimten kan gaan zitten', 'Rustzitplaatsen voorzien', 'Voorzie voldoende afwisseling van houding en rustzitplaatsen, en stimuleer dit bij de werknemers, bv. met een infosessie.', 707),
  ('00000000-0000-4000-8000-000000000001', 'C-IX-01', 'IX', 'IX.1-13', 'Collectieve beschermingsmiddelen', 'De werkgever voert een risicoanalyse uit om na te gaan welke CBM''s nodig zijn.', 'Risicoanalyse collectieve beschermingsmiddelen uitvoeren', 'De werkgever voert een risicoanalyse uit om te bepalen welke collectieve beschermingsmiddelen (CBM''s) nodig zijn om de veiligheid en gezondheid van werknemers te waarborgen. Hierbij wordt rekening gehouden met de aard van de werkzaamheden, de aanwezige risico''s en de meest doeltreffende preventieve maatregelen. Op basis van deze analyse worden passende CBM''s geselecteerd, geïnstalleerd en onderhouden. De resultaten van de risicoanalyse en de genomen maatregelen worden gedocumenteerd en gecommuniceerd naar alle betrokkenen', 801),
  ('00000000-0000-4000-8000-000000000001', 'C-IX-02', 'IX', 'IX.1-12', 'Collectieve beschermingsmiddelen', 'Het verslag van indienststelling van het CBM wordt opgesteld', 'Verslag van indienststelling CBM opstellen', 'De werkgever stelt voor elk collectief beschermingsmiddel (CBM) een verslag van indienststelling op. Dit verslag bevat informatie over de conformiteit met de wettelijke normen, de geschiktheid voor de specifieke werkomstandigheden en de resultaten van technische controles. Het document wordt bewaard als bewijs van naleving van de regelgeving en dient als basis voor periodieke inspecties en onderhoud. Het verslag wordt bijgewerkt bij aanpassingen of vervanging van het CBM.', 802),
  ('00000000-0000-4000-8000-000000000001', 'C-IX-03', 'IX', 'IX.2-5', 'Persoonlijke beschermingsmiddelen', 'De werkgever voert een risicoanalyse uit om na te gaan welke PBM''s nodig zijn.', 'Risicoanalyse persoonlijke beschermingsmiddelen uitvoeren', 'De werkgever voert een risicoanalyse uit om te bepalen welke persoonlijke beschermingsmiddelen (PBM''s) nodig zijn om de werknemers te beschermen tegen specifieke risico''s. Hierbij wordt rekening gehouden met de aard van de werkzaamheden, de mogelijke gevaren, en de mate van blootstelling. Op basis van de analyse worden passende PBM''s geselecteerd, zoals helmen, handschoenen, veiligheidsbrillen of gehoorbescherming. De werkgever zorgt ervoor dat de PBM''s beschikbaar, correct onderhouden en conform de regelgeving zijn. De werknemers worden geïnformeerd en opgeleid over het juiste gebruik van deze middelen. De analyse en de genomen maatregelen worden gedocumenteerd.', 803),
  ('00000000-0000-4000-8000-000000000001', 'C-IX-04', 'IX', 'IX.2-3', 'Persoonlijke beschermingsmiddelen', 'De werkgever stelt PBM''s gratis ter beschikking', 'PBM gratis ter beschikking stellen', 'De werkgever stelt de noodzakelijke persoonlijke beschermingsmiddelen (PBM''s) gratis ter beschikking aan alle werknemers die blootgesteld zijn aan specifieke risico''s. De PBM''s voldoen aan de wettelijke normen en zijn geschikt voor de aard van het werk. Daarnaast zorgt de werkgever voor instructies en opleiding over het juiste gebruik, onderhoud en opslag van de PBM''s. Regelmatige controles worden uitgevoerd om te waarborgen dat de PBM''s in goede staat verkeren en adequaat worden gebruikt.', 804),
  ('00000000-0000-4000-8000-000000000001', 'C-IX-05', 'IX', 'IX.2-13', 'Persoonlijke beschermingsmiddelen', 'Het verslag van indienststelling van het PBM wordt opgesteld', 'Verslag van indienststelling PBM opstellen', 'De werkgever zorgt ervoor dat voor elk persoonlijk beschermingsmiddel (PBM) een verslag van indienststelling wordt opgesteld. Dit verslag omvat informatie over de selectie, conformiteit met wettelijke normen, en geschiktheid van het PBM voor de specifieke werkomstandigheden. Het document wordt bewaard als bewijs van naleving van de regelgeving en is beschikbaar voor inspectie. Het verslag wordt geactualiseerd bij vervanging of wijziging van het PBM.', 805),
  ('00000000-0000-4000-8000-000000000001', 'C-X-01', 'X', 'X.1-2 X.1-3', 'Nachtarbeiders en werknemers in ploegendienst', 'De werkgever maakt een risicoanalyse (en neemt maatregelen) van alle nacht- en ploegenarbeid om te achterhalen welke nachtprestaties bijzondere risico’s of lichamelijke of geestelijke spanningen voor de werknemer met zich meebrengen.', 'Risicoanalyse nacht- en ploegenarbeid uitvoeren', 'Bepaal met een risicoanalyse of de onregelmatige uren extra risico''s of lichamelijke of geestelijke belasting meebrengen. Neem maatregelen en maak duidelijke afspraken met de werknemers over hun beschikbaarheid.', 901),
  ('00000000-0000-4000-8000-000000000001', 'C-X-02', 'X', 'X.2-3', 'Uitzendarbeid', 'Voor elke functie waarvoor men beroep doet op een uitzendkracht zijn de werkpostfiches opgesteld in samenwerking met de IDPB en de preventieadviseur-arbeidsarts.', 'Werkpostfiches voor uitzendkrachten opstellen', 'Stel voor elke functie waarvoor een beroep gedaan wordt op uitzendkrachten, stagiairs of jongeren (o.a. jobstudenten) een werkpostfiche op en laat die goedkeuren door de preventieadviseur en de arbeidsarts. Bezorg de werkpostfiche aan het uitzendkantoor of de school.', 902),
  ('00000000-0000-4000-8000-000000000001', 'C-X-03', 'X', 'X.3-3', 'Jongeren op het werk (= jonger dan 18 jaar)', 'De werkgever maakt een risicoanalyse van de risico''s waaraan jongeren bij hun arbeid blootgesteld zijn.', 'Risicoanalyse jongeren op het werk opstellen', 'Stel een risicoanalyse op voor het werken met jongeren. Jonge werknemers zijn vaker slachtoffer van arbeidsongevallen. De Codex bevat een lijst van werkzaamheden die verboden zijn voor jongeren. Niet enkel de leeftijd telt: ook het soort opleiding (leercontract, leerprogramma) of het type contract (jobstudent) kan ervoor zorgen dat iemand als jongere beschouwd wordt.', 903),
  ('00000000-0000-4000-8000-000000000001', 'C-X-04', 'X', 'X.4-3', 'Stagiairs', 'De werkgever maakt een risicoanalyse van de risico''s waaraan de stagiairs kunnen worden blootgesteld en stelt de preventiemaatregelen vast die moeten in acht genomen worden.', 'Risicoanalyse stagiairs opstellen', 'De werkgever voert een risicoanalyse uit om de specifieke risico''s te identificeren waaraan stagiairs tijdens hun werkzaamheden blootgesteld kunnen worden. Hierbij wordt rekening gehouden met de aard van de taken, de ervaring van de stagiairs en de mogelijke gevaren op de werkplek. Op basis van de resultaten worden preventiemaatregelen vastgesteld, zoals het verstrekken van persoonlijke beschermingsmiddelen (PBM''s), het bieden van gerichte training en instructies, en het begeleiden van stagiairs tijdens hun werkzaamheden. De werkgever zorgt ervoor dat de stagiairs goed geïnformeerd worden over de risico''s en de te nemen voorzorgsmaatregelen. De risicoanalyse en de vastgestelde preventiemaatregelen worden gedocumenteerd en regelmatig herzien.', 904),
  ('00000000-0000-4000-8000-000000000001', 'C-X-05', 'X', 'X.4-4', 'Stagiairs', 'De werkgever stelt de onderwijsinstelling in kennis van de resultaten van de risicoanalyse', 'Onderwijsinstelling informeren over de risicoanalyse', 'De werkgever stelt de onderwijsinstelling op de hoogte van de resultaten van de risicoanalyse, vooral wanneer stagiairs of studenten betrokken zijn bij werkzaamheden. Dit omvat de geïdentificeerde risico''s, de genomen preventiemaatregelen en de specifieke veiligheidsinstructies die aan de stagiairs moeten worden gegeven. De werkgever zorgt ervoor dat de onderwijsinstelling voldoende geïnformeerd is om de nodige stappen te ondernemen ter bescherming van de stagiairs, en waar nodig, wordt er overleg gepleegd om passende maatregelen te waarborgen.', 905),
  ('00000000-0000-4000-8000-000000000001', 'C-X-06', 'X', 'X.5-4', 'Moederschapsbescherming', 'De werkgever maakt een risicoanalyse "moederschapsbescherming".', 'Risicoanalyse moederschapsbescherming opstellen', 'Bepaal de risicoposten en voorzie waar nodig een procedure voor aangepast werk of werkverwijdering. Stel indien van toepassing samen met de arbeidsarts een risicoanalyse op. Blijkt een risico, dan neemt de werkgever op voorstel van de arbeidsarts een van deze maatregelen: een tijdelijke aanpassing van de arbeidsomstandigheden of werktijden, een andere werkpost die verenigbaar is met de gezondheidstoestand, of, als dat onmogelijk is, een schorsing van de arbeidsovereenkomst.', 906),
  ('00000000-0000-4000-8000-000000000001', 'C-X-07', 'X', 'X.5-8', 'Moederschapsbescherming', 'De werkgever brengt de preventieadviseur-arbeidsarts op de hoogte van de toestand van de werkneemster, zodra hij ervan in kennis is gesteld.', 'Arbeidsarts informeren bij zwangerschap', 'Breng de preventieadviseur-arbeidsarts onmiddellijk op de hoogte van de toestand van de werkneemster zodra je ervan in kennis gesteld bent, zodat tijdige opvolging en aanpassingen van de werkplek mogelijk zijn. Behandel de informatie vertrouwelijk. Leg dit vast in een procedure moederschapsbescherming.', 907);
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_checklijst_versie_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.versie := coalesce((SELECT max(versie) FROM checklijst_versie WHERE soort = NEW.soort), 0) + 1;
    NEW.status := 'concept';
    NEW.aangemaakt_op := now();
    NEW.aangemaakt_door := kis_ctx_gebruiker();
    NEW.gepubliceerd_op := NULL;
    NEW.gepubliceerd_door := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'concept' THEN RAISE EXCEPTION 'KIS_CHECKLIJST_GEPUBLICEERD: een gepubliceerde versie kan niet verwijderd worden.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'gepubliceerd' THEN
    RAISE EXCEPTION 'KIS_CHECKLIJST_GEPUBLICEERD: een gepubliceerde versie van de checklijst wijzigt niet meer. Maak een nieuwe versie.';
  END IF;
  IF NEW.soort <> OLD.soort OR NEW.versie <> OLD.versie OR NEW.aangemaakt_op <> OLD.aangemaakt_op
     OR NEW.aangemaakt_door IS DISTINCT FROM OLD.aangemaakt_door THEN
    RAISE EXCEPTION 'Soort, versienummer en aanmaak van een checklijstversie liggen vast.';
  END IF;
  IF NEW.status = 'gepubliceerd' THEN
    IF NOT EXISTS (SELECT 1 FROM checklijst_eis WHERE versie_id = NEW.id) THEN
      RAISE EXCEPTION 'KIS_CHECKLIJST_LEEG: een versie zonder eisen kan niet gepubliceerd worden.';
    END IF;
    NEW.gepubliceerd_op := now();
    NEW.gepubliceerd_door := kis_ctx_gebruiker();
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER checklijst_versie_bewaken BEFORE INSERT OR UPDATE OR DELETE ON "checklijst_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_checklijst_versie_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_checklijst_versie AFTER INSERT OR UPDATE OR DELETE ON "checklijst_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gepubliceerd_door');
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_checklijst_eis_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.versie_id ELSE NEW.versie_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.versie_id <> OLD.versie_id THEN
    RAISE EXCEPTION 'Een eis kan niet naar een andere versie verhuizen.';
  END IF;
  -- Rij vergrendelen: publiceren en wijzigen kunnen niet door elkaar lopen.
  IF NOT EXISTS (SELECT 1 FROM checklijst_versie WHERE id = v AND status = 'concept' FOR UPDATE) THEN
    RAISE EXCEPTION 'KIS_CHECKLIJST_GEPUBLICEERD: eisen wijzigen kan enkel in een conceptversie van de checklijst.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;
--> statement-breakpoint
CREATE TRIGGER checklijst_eis_bewaken BEFORE INSERT OR UPDATE OR DELETE ON "checklijst_eis"
  FOR EACH ROW EXECUTE FUNCTION kis_checklijst_eis_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_checklijst_eis AFTER INSERT OR UPDATE OR DELETE ON "checklijst_eis"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging();
--> statement-breakpoint

/* ---------------- 3. Audit en eisen bijwerken ---------------- */

CREATE TRIGGER log_audit_eigen_eis AFTER INSERT OR UPDATE OR DELETE ON "audit_eigen_eis"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

/*
 * Brengt de eisen van een concept in lijn met de nieuwste gepubliceerde
 * checklijst en de actieve eigen eisen, en vult "vorig resultaat" in uit de
 * vorige audit. Nieuwe eisen krijgen de bewijsdocumenten van de vorige audit
 * mee (verwijzingen, geen kopie). Niets wordt verwijderd: een eis die niet
 * meer in de lijst staat, wordt "vervallen" (ter info).
 */
CREATE OR REPLACE FUNCTION kis_checklijst_laatste(s text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM checklijst_versie WHERE soort = s AND status = 'gepubliceerd' ORDER BY versie DESC LIMIT 1
$$;
--> statement-breakpoint

-- Wordt enkel vanuit triggers aangeroepen (de audit is dan nog een concept; de oproeper houdt de rij vast).
CREATE OR REPLACE FUNCTION kis_audit_eisen_bijwerken(aid uuid, vid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a audit%ROWTYPE;
  e record;
  vv audit_vraag%ROWTYPE;
  nieuw_id uuid;
BEGIN
  SELECT * INTO a FROM audit WHERE id = aid;
  IF a.status <> 'concept' THEN RETURN; END IF;

  FOR e IN
    SELECT 'checklijst' AS herkomst, c.code AS sleutel, c.boek, c.verwijzing, c.categorie, c.eis, c.actie_titel, c.actie_toelichting, c.volgorde
      FROM checklijst_eis c WHERE c.versie_id = vid
    UNION ALL
    SELECT 'eigen', 'E:' || g.id::text, g.boek, g.verwijzing, g.categorie, g.eis, g.actie_titel, g.actie_toelichting, 100000 + g.volgorde
      FROM audit_eigen_eis g WHERE g.bedrijf_id = a.bedrijf_id AND g.soort = a.soort AND g.actief
    UNION ALL
    -- Vrije vaststellingen van de vorige audit: opnieuw te beoordelen.
    SELECT 'vrij', p.sleutel, p.boek, p.verwijzing, p.categorie, p.eis, p.actie_titel, p.actie_toelichting, p.volgorde
      FROM audit_vraag p WHERE p.audit_id = a.vorige_audit_id AND p.herkomst = 'vrij'
  LOOP
    vv := NULL;
    SELECT * INTO vv FROM audit_vraag p WHERE p.audit_id = a.vorige_audit_id AND p.sleutel = e.sleutel;
    IF EXISTS (SELECT 1 FROM audit_vraag WHERE audit_id = aid AND sleutel = e.sleutel) THEN
      UPDATE audit_vraag SET boek = e.boek, verwijzing = e.verwijzing, categorie = e.categorie, eis = e.eis,
        actie_titel = e.actie_titel, actie_toelichting = e.actie_toelichting, volgorde = e.volgorde, vervallen = false,
        nieuw = (a.vorige_audit_id IS NOT NULL AND vv.id IS NULL),
        vorig_resultaat = vv.resultaat, vorige_vaststelling = vv.vaststelling, vorige_vraag_id = vv.id
      WHERE audit_id = aid AND sleutel = e.sleutel;
    ELSE
      INSERT INTO audit_vraag (bedrijf_id, audit_id, herkomst, sleutel, boek, verwijzing, categorie, eis, actie_titel, actie_toelichting,
        volgorde, nieuw, vorig_resultaat, vorige_vaststelling, vorige_vraag_id)
      VALUES (a.bedrijf_id, aid, e.herkomst, e.sleutel, e.boek, e.verwijzing, e.categorie, e.eis, e.actie_titel, e.actie_toelichting,
        e.volgorde, a.vorige_audit_id IS NOT NULL AND vv.id IS NULL, vv.resultaat, vv.vaststelling, vv.id)
      RETURNING id INTO nieuw_id;
      IF vv.id IS NOT NULL THEN
        INSERT INTO koppeling (bedrijf_id, bron_type, bron_id, doel_type, doel_id, gekoppeld_door)
        SELECT a.bedrijf_id, 'audit_vraag', nieuw_id::text, 'document', k.doel_id, coalesce(kis_ctx_gebruiker(), a.aangemaakt_door)
          FROM koppeling k
         WHERE k.bedrijf_id = a.bedrijf_id AND k.bron_type = 'audit_vraag' AND k.bron_id = vv.id::text
           AND k.doel_type = 'document' AND k.ontkoppeld_op IS NULL
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END LOOP;

  -- Niet meer in de lijst: vervallen (enkel checklijst en eigen eisen; vrije vaststellingen blijven).
  UPDATE audit_vraag q SET vervallen = true, resultaat = NULL
   WHERE q.audit_id = aid AND q.herkomst = 'checklijst' AND NOT q.vervallen
     AND NOT EXISTS (SELECT 1 FROM checklijst_eis c WHERE c.versie_id = vid AND c.code = q.sleutel);
  UPDATE audit_vraag q SET vervallen = true, resultaat = NULL
   WHERE q.audit_id = aid AND q.herkomst = 'eigen' AND NOT q.vervallen
     AND NOT EXISTS (SELECT 1 FROM audit_eigen_eis g WHERE 'E:' || g.id::text = q.sleutel AND g.actief);
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_audit_eisen_bijwerken(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_checklijst_laatste(text) FROM PUBLIC;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_audit_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  intern boolean := pg_trigger_depth() > 1;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'concept' THEN RAISE EXCEPTION 'Een audit begint altijd als concept.'; END IF;
    NEW.aangemaakt_op := now();
    NEW.gewijzigd_op := NEW.aangemaakt_op;
    NEW.jaar := extract(year FROM now() AT TIME ZONE 'Europe/Brussels')::integer;
    NEW.volgnummer := kis_volgnummer(NEW.bedrijf_id, 'audit', NEW.jaar);
    NEW.geopend_op := NULL; NEW.geopend_door := NULL; NEW.afgesloten_op := NULL; NEW.afgesloten_door := NULL;
    NEW.checklijst_versie_id := kis_checklijst_laatste(NEW.soort);
    IF NEW.checklijst_versie_id IS NULL THEN RAISE EXCEPTION 'KIS_GEEN_CHECKLIJST: er is nog geen gepubliceerde checklijst.'; END IF;
    IF NEW.vorige_audit_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM audit WHERE id = NEW.vorige_audit_id
         AND bedrijf_id = NEW.bedrijf_id AND soort = NEW.soort AND status = 'afgesloten') THEN
      RAISE EXCEPTION 'De vorige audit moet een afgesloten audit van dezelfde soort zijn.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.soort <> OLD.soort OR NEW.jaar <> OLD.jaar
     OR NEW.volgnummer <> OLD.volgnummer OR NEW.aangemaakt_op <> OLD.aangemaakt_op OR NEW.aangemaakt_door <> OLD.aangemaakt_door
     OR NEW.vorige_audit_id IS DISTINCT FROM OLD.vorige_audit_id THEN
    RAISE EXCEPTION 'Nummer, soort, aanmaak en vorige audit liggen vast.';
  END IF;
  IF NEW.checklijst_versie_id IS DISTINCT FROM OLD.checklijst_versie_id AND OLD.status = 'concept' AND NEW.status = 'geopend' THEN
    NULL; -- gezet bij het openen (hieronder)
  ELSIF NEW.checklijst_versie_id IS DISTINCT FROM OLD.checklijst_versie_id AND NOT (intern AND OLD.status = 'concept') THEN
    RAISE EXCEPTION 'De checklijstversie van een audit wijzigt enkel automatisch, in een concept.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'concept' AND NEW.status = 'geopend' THEN
      IF EXISTS (SELECT 1 FROM audit WHERE bedrijf_id = NEW.bedrijf_id AND soort = NEW.soort AND status = 'geopend' AND id <> NEW.id) THEN
        RAISE EXCEPTION 'KIS_AUDIT_AL_GEOPEND: er is al een geopende audit. Sluit die eerst af.';
      END IF;
      NEW.checklijst_versie_id := kis_checklijst_laatste(NEW.soort);
      PERFORM kis_audit_eisen_bijwerken(NEW.id, NEW.checklijst_versie_id);
      NEW.geopend_op := now();
      NEW.geopend_door := kis_ctx_gebruiker();
    ELSIF OLD.status = 'geopend' AND NEW.status = 'afgesloten' THEN
      IF NOT intern THEN RAISE EXCEPTION 'Afsluiten gebeurt via een afsluiting (datum en momentopname).'; END IF;
    ELSIF OLD.status = 'afgesloten' AND NEW.status = 'geopend' THEN
      -- Heropenen (BESLIST Rob): met reden; enkel de laatste afgesloten audit zolang haar opvolger nog een concept is.
      IF kis_ctx_toelichting() IS NULL THEN
        RAISE EXCEPTION 'KIS_AUDIT_REDEN: geef een reden om de audit te heropenen.';
      END IF;
      IF EXISTS (SELECT 1 FROM audit WHERE vorige_audit_id = NEW.id AND status <> 'concept') THEN
        RAISE EXCEPTION 'KIS_AUDIT_NIET_HEROPENEN: de volgende audit is al geopend of afgesloten. Corrigeer via die audit.';
      END IF;
      IF EXISTS (SELECT 1 FROM audit WHERE bedrijf_id = NEW.bedrijf_id AND soort = NEW.soort AND status = 'geopend' AND id <> NEW.id) THEN
        RAISE EXCEPTION 'KIS_AUDIT_AL_GEOPEND: er is al een geopende audit. Sluit die eerst af.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Deze statuswijziging van een audit is niet toegelaten.';
    END IF;
  ELSIF OLD.status = 'afgesloten' THEN
    RAISE EXCEPTION 'KIS_AUDIT_AFGESLOTEN: een afgesloten audit wijzigt niet. Heropen ze eerst (met reden).';
  END IF;
  IF (NEW.afgesloten_op IS DISTINCT FROM OLD.afgesloten_op OR NEW.afgesloten_door IS DISTINCT FROM OLD.afgesloten_door) AND NOT intern THEN
    RAISE EXCEPTION 'De afsluitdatum wordt enkel bij het afsluiten gezet.';
  END IF;
  IF NEW.gpp_id IS NOT NULL AND NEW.gpp_id IS DISTINCT FROM OLD.gpp_id
     AND NOT EXISTS (SELECT 1 FROM plan WHERE id = NEW.gpp_id AND bedrijf_id = NEW.bedrijf_id AND soort = 'gpp') THEN
    RAISE EXCEPTION 'KIS_AUDIT_PLAN: kies een GPP van dit bedrijf.';
  END IF;
  IF NEW.jap_id IS NOT NULL AND NEW.jap_id IS DISTINCT FROM OLD.jap_id
     AND NOT EXISTS (SELECT 1 FROM plan WHERE id = NEW.jap_id AND bedrijf_id = NEW.bedrijf_id AND soort = 'jap') THEN
    RAISE EXCEPTION 'KIS_AUDIT_PLAN: kies een JAP van dit bedrijf.';
  END IF;
  IF intern AND NEW.status = OLD.status THEN
    -- Automatische bijwerking (bv. nieuwe checklijstversie): geen inhoudelijke wijziging door iemand.
    NEW.gewijzigd_op := OLD.gewijzigd_op;
    NEW.gewijzigd_door := OLD.gewijzigd_door;
  ELSE
    NEW.gewijzigd_op := now();
    NEW.gewijzigd_door := coalesce(kis_ctx_gebruiker(), OLD.gewijzigd_door);
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_bewaken BEFORE INSERT OR UPDATE ON "audit"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_audit AFTER INSERT OR UPDATE OR DELETE ON "audit"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'aangemaakt_door', 'gewijzigd_op', 'gewijzigd_door');
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_audit_na_wijziging() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w jsonb := '[]'::jsonb;
  k text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, tijdstip, door, toelichting)
    VALUES (NEW.bedrijf_id, NEW.id, 'aangemaakt', NEW.aangemaakt_op, NEW.aangemaakt_door, kis_ctx_toelichting());
    PERFORM kis_audit_eisen_bijwerken(NEW.id, NEW.checklijst_versie_id);
    RETURN NULL;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, door, toelichting, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, CASE WHEN OLD.status = 'afgesloten' THEN 'heropend' ELSE NEW.status END,
            kis_ctx_gebruiker(), kis_ctx_toelichting(), jsonb_build_object('van', OLD.status, 'naar', NEW.status));
    RETURN NULL;
  END IF;
  FOREACH k IN ARRAY ARRAY['titel', 'auditoren', 'omvang', 'gpp_id', 'jap_id'] LOOP
    IF (to_jsonb(OLD) -> k) IS DISTINCT FROM (to_jsonb(NEW) -> k) THEN
      w := w || jsonb_build_object('veld', k, 'oud', to_jsonb(OLD) -> k, 'nieuw', to_jsonb(NEW) -> k);
    END IF;
  END LOOP;
  IF jsonb_array_length(w) > 0 THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, door, gegevens)
    VALUES (NEW.bedrijf_id, NEW.id, 'gewijzigd', kis_ctx_gebruiker(), jsonb_build_object('wijzigingen', w));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_na_wijziging AFTER INSERT OR UPDATE ON "audit"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_na_wijziging();
--> statement-breakpoint

-- Concepten volgen automatisch: nieuwe of gewijzigde eigen eisen en een nieuw gepubliceerde checklijst.
CREATE OR REPLACE FUNCTION kis_audit_concepten_bijwerken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c record;
BEGIN
  IF TG_TABLE_NAME = 'checklijst_versie' THEN
    IF NOT (NEW.status = 'gepubliceerd' AND OLD.status = 'concept') THEN RETURN NULL; END IF;
    FOR c IN SELECT id FROM audit WHERE soort = NEW.soort AND status = 'concept' FOR UPDATE LOOP
      UPDATE audit SET checklijst_versie_id = NEW.id WHERE id = c.id;
      PERFORM kis_audit_eisen_bijwerken(c.id, NEW.id);
    END LOOP;
  ELSE
    FOR c IN SELECT id, checklijst_versie_id FROM audit WHERE bedrijf_id = NEW.bedrijf_id AND soort = NEW.soort AND status = 'concept' FOR UPDATE LOOP
      PERFORM kis_audit_eisen_bijwerken(c.id, c.checklijst_versie_id);
    END LOOP;
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER checklijst_versie_concepten AFTER UPDATE ON "checklijst_versie"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_concepten_bijwerken();
--> statement-breakpoint
CREATE TRIGGER audit_eigen_eis_concepten AFTER INSERT OR UPDATE ON "audit_eigen_eis"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_concepten_bijwerken();
--> statement-breakpoint

/* ---------------- 4. Beoordelingen ---------------- */

CREATE OR REPLACE FUNCTION kis_audit_vraag_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  intern boolean := pg_trigger_depth() > 1;
  st text;
BEGIN
  SELECT status INTO st FROM audit
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.audit_id ELSE NEW.audit_id END
     AND bedrijf_id = CASE WHEN TG_OP = 'DELETE' THEN OLD.bedrijf_id ELSE NEW.bedrijf_id END;
  IF st IS NULL THEN RAISE EXCEPTION 'Onbekende audit.'; END IF;
  IF st = 'afgesloten' THEN
    RAISE EXCEPTION 'KIS_AUDIT_AFGESLOTEN: een afgesloten audit wijzigt niet. Heropen ze eerst (met reden).';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.herkomst <> 'vrij' OR st <> 'geopend' THEN
      RAISE EXCEPTION 'Enkel een vrije vaststelling in een geopende audit kan verwijderd worden.';
    END IF;
    IF EXISTS (SELECT 1 FROM koppeling k WHERE k.bedrijf_id = OLD.bedrijf_id AND k.ontkoppeld_op IS NULL
               AND ((k.bron_type = 'audit_vraag' AND k.bron_id = OLD.id::text) OR (k.doel_type = 'audit_vraag' AND k.doel_id = OLD.id::text))) THEN
      RAISE EXCEPTION 'KIS_VRAAG_GEKOPPELD: deze vaststelling heeft nog koppelingen (acties, documenten of logboek).';
    END IF;
    IF OLD.vorige_vraag_id IS NOT NULL THEN
      RAISE EXCEPTION 'KIS_VRAAG_VORIGE: deze vaststelling komt uit de vorige audit. Beoordeel ze (bv. OK of NVT).';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT intern THEN
      IF NEW.herkomst <> 'vrij' THEN RAISE EXCEPTION 'Eisen uit de checklijst komen er automatisch in.'; END IF;
      IF st <> 'geopend' THEN RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: vaststellingen toevoegen kan enkel in een geopende audit.'; END IF;
      NEW.sleutel := 'V:' || NEW.id::text;
      NEW.nieuw := true; NEW.vervallen := false;
      NEW.vorig_resultaat := NULL; NEW.vorige_vaststelling := NULL; NEW.vorige_vraag_id := NULL;
    END IF;
    NEW.aangemaakt_op := now();
    IF NEW.resultaat IS NOT NULL OR NEW.vaststelling IS NOT NULL THEN
      IF st <> 'geopend' THEN RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: beoordelen kan enkel in een geopende audit.'; END IF;
      NEW.beoordeeld_op := now(); NEW.beoordeeld_door := kis_ctx_gebruiker();
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.id <> OLD.id OR NEW.bedrijf_id <> OLD.bedrijf_id OR NEW.audit_id <> OLD.audit_id OR NEW.herkomst <> OLD.herkomst
     OR NEW.sleutel <> OLD.sleutel OR NEW.aangemaakt_op <> OLD.aangemaakt_op THEN
    RAISE EXCEPTION 'Herkomst en sleutel van een eis in een audit liggen vast.';
  END IF;
  IF NOT intern AND (NEW.vervallen IS DISTINCT FROM OLD.vervallen OR NEW.nieuw IS DISTINCT FROM OLD.nieuw
     OR NEW.vorig_resultaat IS DISTINCT FROM OLD.vorig_resultaat OR NEW.vorige_vaststelling IS DISTINCT FROM OLD.vorige_vaststelling
     OR NEW.vorige_vraag_id IS DISTINCT FROM OLD.vorige_vraag_id OR NEW.volgorde IS DISTINCT FROM OLD.volgorde) THEN
    RAISE EXCEPTION 'Deze gegevens worden automatisch bijgehouden.';
  END IF;
  IF NOT intern AND (NEW.boek, NEW.verwijzing, NEW.categorie, NEW.eis, NEW.actie_titel, NEW.actie_toelichting)
       IS DISTINCT FROM (OLD.boek, OLD.verwijzing, OLD.categorie, OLD.eis, OLD.actie_titel, OLD.actie_toelichting) THEN
    IF OLD.herkomst <> 'vrij' THEN RAISE EXCEPTION 'De tekst van een eis uit de checklijst wijzig je niet in de audit.'; END IF;
    IF st <> 'geopend' THEN RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: wijzigen kan enkel in een geopende audit.'; END IF;
  END IF;
  IF (NEW.resultaat IS DISTINCT FROM OLD.resultaat OR NEW.vaststelling IS DISTINCT FROM OLD.vaststelling) AND NOT intern THEN
    IF st <> 'geopend' THEN RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: beoordelen kan enkel in een geopende audit.'; END IF;
    IF OLD.vervallen THEN RAISE EXCEPTION 'KIS_VRAAG_VERVALLEN: deze eis staat niet meer in de checklijst.'; END IF;
    NEW.beoordeeld_op := now();
    NEW.beoordeeld_door := kis_ctx_gebruiker();
  ELSIF NOT intern THEN
    NEW.beoordeeld_op := OLD.beoordeeld_op;
    NEW.beoordeeld_door := OLD.beoordeeld_door;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_vraag_bewaken BEFORE INSERT OR UPDATE OR DELETE ON "audit_vraag"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_vraag_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_audit_vraag AFTER INSERT OR UPDATE OR DELETE ON "audit_vraag"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('aangemaakt_op', 'beoordeeld_op', 'beoordeeld_door');
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_audit_vraag_noteren() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, door, gegevens)
    VALUES (NEW.bedrijf_id, NEW.audit_id, 'vaststelling_toegevoegd', kis_ctx_gebruiker(),
            jsonb_build_object('vraag', NEW.id, 'categorie', NEW.categorie, 'resultaat', NEW.resultaat));
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, door, gegevens)
    VALUES (OLD.bedrijf_id, OLD.audit_id, 'vaststelling_verwijderd', kis_ctx_gebruiker(),
            jsonb_build_object('vraag', OLD.id, 'categorie', OLD.categorie, 'eis', OLD.eis));
  ELSIF NEW.resultaat IS DISTINCT FROM OLD.resultaat OR NEW.vaststelling IS DISTINCT FROM OLD.vaststelling THEN
    INSERT INTO audit_gebeurtenis (bedrijf_id, audit_id, soort, door, gegevens)
    VALUES (NEW.bedrijf_id, NEW.audit_id, 'beoordeeld', kis_ctx_gebruiker(),
            jsonb_build_object('vraag', NEW.id, 'sleutel', NEW.sleutel, 'categorie', NEW.categorie,
                               'oud', OLD.resultaat, 'nieuw', NEW.resultaat,
                               'vaststelling_gewijzigd', NEW.vaststelling IS DISTINCT FROM OLD.vaststelling));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_vraag_noteren AFTER INSERT OR UPDATE OR DELETE ON "audit_vraag"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_vraag_noteren();
--> statement-breakpoint

/* ---------------- 5. Afsluiten ---------------- */

/** Vaste momentopname van een audit: gegevens, eisen met beoordeling, acties en documenten zoals ze nu zijn. */
CREATE OR REPLACE FUNCTION kis_audit_momentopname(aid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'nummer', 'AUD-' || a.jaar || '-' || lpad(a.volgnummer::text, 4, '0'),
    'titel', a.titel, 'soort', a.soort, 'auditoren', a.auditoren, 'omvang', a.omvang,
    'geopend_op', a.geopend_op,
    'checklijst', (SELECT jsonb_build_object('versie', c.versie, 'titel', c.titel) FROM checklijst_versie c WHERE c.id = a.checklijst_versie_id),
    'bedrijf', (SELECT jsonb_build_object('naam', b.naam, 'aantal_werknemers', b.aantal_werknemers, 'categorie_onderneming', b.categorie_onderneming)
                  FROM bedrijf b WHERE b.id = a.bedrijf_id),
    'gpp', (SELECT CASE WHEN p.id IS NULL THEN NULL ELSE 'GPP ' || p.beginjaar || '–' || p.eindjaar END FROM plan p WHERE p.id = a.gpp_id),
    'jap', (SELECT CASE WHEN p.id IS NULL THEN NULL ELSE 'JAP ' || p.beginjaar END FROM plan p WHERE p.id = a.jap_id),
    'vragen', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
          'id', q.id, 'herkomst', q.herkomst, 'sleutel', q.sleutel, 'boek', q.boek, 'verwijzing', q.verwijzing,
          'categorie', q.categorie, 'eis', q.eis, 'resultaat', q.resultaat, 'vaststelling', q.vaststelling,
          'vervallen', q.vervallen, 'nieuw', q.nieuw, 'vorig_resultaat', q.vorig_resultaat,
          'acties', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'id', x.id, 'nummer', 'ACT-' || x.jaar || '-' || lpad(x.volgnummer::text, 4, '0'), 'titel', x.titel,
                'prioriteit', x.prioriteit, 'gepland_jaar', x.gepland_jaar, 'deadline', x.deadline,
                'verantwoordelijke', coalesce(pv.voornaam || ' ' || pv.achternaam, ev.naam, xv.naam, x.verantwoordelijke_functie),
                'status', x.status, 'voortgang', x.voortgang, 'middelen', x.middelen) ORDER BY x.jaar, x.volgnummer)
              FROM koppeling k
              JOIN actie x ON x.id::text = k.doel_id AND x.bedrijf_id = k.bedrijf_id AND x.verwijderd_op IS NULL
              LEFT JOIN persoon pv ON pv.id = x.verantwoordelijke_id
              LEFT JOIN organisatie_eenheid ev ON ev.id = x.verantwoordelijke_eenheid_id
              LEFT JOIN externe_organisatie xv ON xv.id = x.verantwoordelijke_extern_id
             WHERE k.bedrijf_id = q.bedrijf_id AND k.bron_type = 'audit_vraag' AND k.bron_id = q.id::text
               AND k.doel_type = 'actie' AND k.ontkoppeld_op IS NULL), '[]'::jsonb),
          'documenten', coalesce((
            SELECT jsonb_agg(jsonb_build_object('id', d.id, 'nummer', 'DOC-' || d.jaar || '-' || lpad(d.volgnummer::text, 4, '0'),
                                                'titel', CASE WHEN d.vertrouwelijk THEN '(vertrouwelijk document)' ELSE d.titel END)
                             ORDER BY d.jaar, d.volgnummer)
              FROM koppeling k JOIN document d ON d.id::text = k.doel_id AND d.bedrijf_id = k.bedrijf_id
             WHERE k.bedrijf_id = q.bedrijf_id AND k.bron_type = 'audit_vraag' AND k.bron_id = q.id::text
               AND k.doel_type = 'document' AND k.ontkoppeld_op IS NULL), '[]'::jsonb)
        ) ORDER BY q.volgorde, q.aangemaakt_op)
        FROM audit_vraag q WHERE q.audit_id = a.id), '[]'::jsonb))
  FROM audit a WHERE a.id = aid
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kis_audit_momentopname(uuid) FROM PUBLIC;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION kis_audit_afsluiting_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a audit%ROWTYPE;
  lijst text;
  n integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Een afsluiting kan niet gewijzigd worden. Heropen de audit en sluit ze opnieuw af.';
  END IF;
  SELECT * INTO a FROM audit WHERE id = NEW.audit_id AND bedrijf_id = NEW.bedrijf_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onbekende audit.'; END IF;
  IF a.status <> 'geopend' THEN RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: enkel een geopende audit kan afgesloten worden.'; END IF;
  IF NEW.afgesloten_op > kis_vandaag() THEN
    RAISE EXCEPTION 'KIS_AFSLUITEN_TOEKOMST: de datum van afsluiting ligt in de toekomst.';
  END IF;
  SELECT count(*) INTO n FROM audit_vraag WHERE audit_id = a.id AND NOT vervallen AND resultaat IS NULL;
  IF n > 0 THEN
    RAISE EXCEPTION 'KIS_AUDIT_ONBEOORDEELD: % % nog niet beoordeeld.', n, CASE WHEN n = 1 THEN 'eis is' ELSE 'eisen zijn' END;
  END IF;
  -- BESLIST Rob: een NOK zonder actie blokkeert het afsluiten (een geschrapte actie telt niet).
  SELECT string_agg(coalesce(nullif(q.verwijzing, ''), q.categorie), ', ' ORDER BY q.volgorde) INTO lijst
    FROM audit_vraag q
   WHERE q.audit_id = a.id AND q.resultaat = 'nok'
     AND NOT EXISTS (SELECT 1 FROM koppeling k JOIN actie x ON x.id::text = k.doel_id AND x.bedrijf_id = k.bedrijf_id
                      WHERE k.bedrijf_id = q.bedrijf_id AND k.bron_type = 'audit_vraag' AND k.bron_id = q.id::text
                        AND k.doel_type = 'actie' AND k.ontkoppeld_op IS NULL AND x.verwijderd_op IS NULL AND x.status <> 'geschrapt');
  IF lijst IS NOT NULL THEN
    RAISE EXCEPTION 'KIS_AUDIT_NOK_ZONDER_ACTIE: elke NOK heeft een actie nodig. Nog zonder actie: %', left(lijst, 600);
  END IF;
  NEW.versie := coalesce((SELECT max(versie) FROM audit_afsluiting WHERE audit_id = a.id), 0) + 1;
  NEW.geregistreerd_op := now();
  NEW.geregistreerd_door := coalesce(kis_ctx_gebruiker(), NEW.geregistreerd_door);
  NEW.momentopname := kis_audit_momentopname(a.id);
  UPDATE audit SET status = 'afgesloten', afgesloten_op = NEW.afgesloten_op, afgesloten_door = NEW.geregistreerd_door WHERE id = a.id;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_afsluiting_bewaken BEFORE INSERT OR UPDATE ON "audit_afsluiting"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_afsluiting_bewaken();
--> statement-breakpoint
CREATE TRIGGER log_audit_afsluiting AFTER INSERT OR UPDATE OR DELETE ON "audit_afsluiting"
  FOR EACH ROW EXECUTE FUNCTION kis_log_wijziging('momentopname', 'geregistreerd_door');
--> statement-breakpoint

-- Na afsluiten: één nieuw concept (VISIE Rob), of het bestaande concept bijwerken na heropenen en opnieuw afsluiten.
CREATE OR REPLACE FUNCTION kis_audit_na_afsluiting() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a audit%ROWTYPE;
  opvolger uuid;
BEGIN
  SELECT * INTO a FROM audit WHERE id = NEW.audit_id;
  UPDATE audit_gebeurtenis SET gegevens = gegevens || jsonb_build_object('versie', NEW.versie, 'afgesloten_op', NEW.afgesloten_op)
   WHERE id = (SELECT max(id) FROM audit_gebeurtenis WHERE audit_id = a.id AND soort = 'afgesloten');
  SELECT id INTO opvolger FROM audit WHERE vorige_audit_id = a.id;
  IF opvolger IS NULL THEN
    INSERT INTO audit (bedrijf_id, soort, jaar, volgnummer, titel, status, vorige_audit_id, auditoren, omvang, aangemaakt_door, gewijzigd_door)
    VALUES (a.bedrijf_id, a.soort, 0, 0, a.titel, 'concept', a.id, a.auditoren, a.omvang, NEW.geregistreerd_door, NEW.geregistreerd_door);
  ELSE
    UPDATE audit SET checklijst_versie_id = kis_checklijst_laatste(a.soort) WHERE id = opvolger;
    PERFORM kis_audit_eisen_bijwerken(opvolger, kis_checklijst_laatste(a.soort));
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_na_afsluiting AFTER INSERT ON "audit_afsluiting"
  FOR EACH ROW EXECUTE FUNCTION kis_audit_na_afsluiting();
--> statement-breakpoint

/* ---------------- 6. Koppelingen met eisen ---------------- */

-- Een eis aan een kant van een koppeling moet bestaan in hetzelfde bedrijf; in een afgesloten audit verandert niets.
-- Acties koppelen aan een eis kan enkel in een geopende audit.
CREATE OR REPLACE FUNCTION kis_koppeling_audit_bewaken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kant record;
  st text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.ontkoppeld_op IS NOT DISTINCT FROM OLD.ontkoppeld_op THEN RETURN NEW; END IF;
  FOR kant IN SELECT * FROM (VALUES (NEW.bron_type, NEW.bron_id, NEW.doel_type), (NEW.doel_type, NEW.doel_id, NEW.bron_type)) AS v(t, i, ander)
              WHERE t = 'audit_vraag' LOOP
    SELECT au.status INTO st FROM audit_vraag q JOIN audit au ON au.id = q.audit_id
     WHERE q.id::text = kant.i AND q.bedrijf_id = NEW.bedrijf_id;
    IF st IS NULL THEN RAISE EXCEPTION 'KIS_VRAAG_ONBEKEND: deze eis bestaat niet (meer) in dit bedrijf.'; END IF;
    IF st = 'afgesloten' THEN
      RAISE EXCEPTION 'KIS_AUDIT_AFGESLOTEN: een afgesloten audit wijzigt niet. Heropen ze eerst (met reden).';
    END IF;
    IF kant.ander = 'actie' AND st <> 'geopend' AND TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'KIS_AUDIT_NIET_GEOPEND: acties koppelen kan enkel in een geopende audit.';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER koppeling_audit_bewaken BEFORE INSERT OR UPDATE ON "koppeling"
  FOR EACH ROW EXECUTE FUNCTION kis_koppeling_audit_bewaken();
--> statement-breakpoint

/* ---------------- 7. Rijbeveiliging en rechten ---------------- */

GRANT SELECT, INSERT, UPDATE, DELETE ON "checklijst_versie", "checklijst_eis" TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "audit_eigen_eis", "audit" TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "audit_vraag" TO kis_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "audit_afsluiting" TO kis_app;
--> statement-breakpoint
GRANT SELECT ON "audit_gebeurtenis" TO kis_app;
--> statement-breakpoint
ALTER TABLE "checklijst_versie" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "checklijst_eis" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_eigen_eis" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_vraag" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_afsluiting" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_gebeurtenis" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Checklijst: iedereen leest de gepubliceerde versies; enkel KIS-beheer (platformcontext) schrijft en ziet concepten.
CREATE POLICY checklijst_versie_lezen ON "checklijst_versie" FOR SELECT TO kis_app
  USING (status = 'gepubliceerd' OR kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_versie_toevoegen ON "checklijst_versie" FOR INSERT TO kis_app WITH CHECK (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_versie_wijzigen ON "checklijst_versie" FOR UPDATE TO kis_app USING (kis_ctx_platform()) WITH CHECK (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_versie_verwijderen ON "checklijst_versie" FOR DELETE TO kis_app USING (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_eis_lezen ON "checklijst_eis" FOR SELECT TO kis_app
  USING (kis_ctx_platform() OR EXISTS (SELECT 1 FROM checklijst_versie v WHERE v.id = versie_id AND v.status = 'gepubliceerd'));
--> statement-breakpoint
CREATE POLICY checklijst_eis_toevoegen ON "checklijst_eis" FOR INSERT TO kis_app WITH CHECK (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_eis_wijzigen ON "checklijst_eis" FOR UPDATE TO kis_app USING (kis_ctx_platform()) WITH CHECK (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY checklijst_eis_verwijderen ON "checklijst_eis" FOR DELETE TO kis_app USING (kis_ctx_platform());
--> statement-breakpoint
CREATE POLICY audit_eigen_eis_alles ON "audit_eigen_eis" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY audit_alles ON "audit" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY audit_vraag_alles ON "audit_vraag" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY audit_afsluiting_alles ON "audit_afsluiting" FOR ALL TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf()) WITH CHECK (bedrijf_id = kis_ctx_bedrijf());
--> statement-breakpoint
CREATE POLICY audit_gebeurtenis_lezen ON "audit_gebeurtenis" FOR SELECT TO kis_app
  USING (bedrijf_id = kis_ctx_bedrijf());
