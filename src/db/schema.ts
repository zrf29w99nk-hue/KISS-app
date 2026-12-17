/**
 * Databankstructuur.
 *
 * Stap 1: accounts (via de inlogbibliotheek Better Auth), bedrijven, toegang
 * per bedrijf met rol, en modules per bedrijf.
 *
 * Regels:
 * - Elk bedrijfsgegeven hangt aan precies één bedrijf (bedrijf_id).
 * - Gebruikersaccounts zijn het enige gedeelde gegeven tussen bedrijven.
 * - Niets wordt hard verwijderd: toegang wordt ingetrokken (met wie en wanneer),
 *   verwijzingen blokkeren verwijderen ("restrict").
 * - Rijbeveiliging (Row Level Security) staat in de migratie 0001_rijbeveiliging.sql.
 */
import { sql } from "drizzle-orm";
import {
  bigint, boolean, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

/* ---------- Accounts (tabellen zoals Better Auth ze verwacht) ---------- */

export const user = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /** KIS-beheerder: mag bedrijven aanmaken en modules (abonnement) instellen. Geeft géén toegang tot bedrijfsgegevens. */
  kisBeheerder: boolean("kis_beheerder").notNull().default(false),
  /** Moet bij de volgende aanmelding eerst een eigen wachtwoord kiezen. */
  wachtwoordWijzigen: boolean("wachtwoord_wijzigen").notNull().default(false),
  /** Account geblokkeerd voor heel KIS (los van toegang per bedrijf). */
  geblokkeerd: boolean("geblokkeerd").notNull().default(false),
});

export const session = pgTable("auth_session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("auth_session_user_idx").on(t.userId)]);

export const account = pgTable("auth_account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("auth_account_user_idx").on(t.userId)]);

export const verification = pgTable("auth_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("auth_verification_identifier_idx").on(t.identifier)]);

/* ---------- Bedrijven en toegang ---------- */

/** Een klantbedrijf. Het volledige bedrijfsprofiel volgt in stap 5 en 7. */
export const bedrijf = pgTable("bedrijf", {
  id: uuid("id").primaryKey().defaultRandom(),
  naam: text("naam").notNull(),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  /* Stap 5: bedrijfsidentiteit (bedrijfsprofiel deel I). Alles optioneel behalve de naam. */
  vennootschapsvorm: text("vennootschapsvorm"),
  /** Belgisch ondernemingsnummer (= basis van het btw-nummer), 10 cijfers zonder punten. */
  ondernemingsnummer: text("ondernemingsnummer"),
  activiteiten: text("activiteiten"),
  adresStraat: text("adres_straat"),
  adresPostcode: text("adres_postcode"),
  adresGemeente: text("adres_gemeente"),
  adresLand: text("adres_land"),
  telefoon: text("telefoon"),
  email: text("email"),
  website: text("website"),
  /* Stap 7: bedrijfsprofiel deel II. */
  /** Huisstijlkleur (#rrggbb) voor sjablonen en exports (stap 12). BESLIST door Rob (2026-12-14). */
  huisstijlKleur: text("huisstijl_kleur"),
  /** Huidig logo (PNG of JPG). Verwijzende sleutel naar bestand(id, bedrijf_id) staat in migratie 0019. */
  logoBestandId: uuid("logo_bestand_id"),
  /** Praktische noodgegevens voor het hele bedrijf (vrije tekst, geen wettelijke inhoud). */
  noodVerzamelplaats: text("nood_verzamelplaats"),
  noodEhbo: text("nood_ehbo"),
  noodNummers: text("nood_nummers"),
  /* Stap 8 (aanvulling 16/12): gegevens voor de beschrijving van de organisatie in GPP/JAP. */
  aantalWerknemers: integer("aantal_werknemers"),
  /** Categorie van de onderneming (A, B, C of D; Codex boek II, te valideren). */
  categorieOnderneming: text("categorie_onderneming"),
  /** Opleidingsniveau van de interne preventieadviseur (code, te valideren). */
  ipaOpleidingsniveau: text("ipa_opleidingsniveau"),
});

/**
 * Expliciete toegang: "account X werkt in bedrijf Y met rol Z".
 * Een rolwijziging trekt de oude toegang in en maakt een nieuwe aan, zodat de
 * historiek bewaard blijft. Hoogstens één actieve toegang per account en bedrijf.
 */
export const toegang = pgTable("toegang", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  gebruikerId: text("gebruiker_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  rol: text("rol").notNull(),
  toegekendOp: timestamp("toegekend_op", { withTimezone: true }).notNull().defaultNow(),
  toegekendDoor: text("toegekend_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  ingetrokkenOp: timestamp("ingetrokken_op", { withTimezone: true }),
  ingetrokkenDoor: text("ingetrokken_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  uniqueIndex("toegang_een_actieve_per_bedrijf").on(t.bedrijfId, t.gebruikerId).where(sql`${t.ingetrokkenOp} is null`),
  index("toegang_gebruiker_idx").on(t.gebruikerId),
]);

/**
 * Modules in het abonnement van een bedrijf. Basismodules zijn altijd
 * beschikbaar en staan hier niet in. Ontbreekt een rij, dan staat de module uit.
 */
export const bedrijfModule = pgTable("bedrijf_module", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  moduleSlug: text("module_slug").notNull(),
  actief: boolean("actief").notNull(),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.moduleSlug] })]);

/* ---------- Stap 2: technisch activiteitenlog ---------- */

/**
 * Technisch activiteitenlog: wie wijzigde wat, wanneer, op veldniveau.
 * Enkel voor bedrijfsadmins en consultants met beheerrecht. Dit is géén
 * inhoudelijk logboek (dat volgt in stap 3).
 *
 * De rijen worden uitsluitend door databanktriggers geschreven (migratie
 * 0003). De app kan het log lezen, maar niet schrijven, wijzigen of wissen.
 * Bewust zonder verwijzende sleutels: het log moet alles overleven.
 */
export const activiteitLog = pgTable("activiteit_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  tijdstip: timestamp("tijdstip", { withTimezone: true }).notNull().defaultNow(),
  /** Leeg voor wijzigingen aan accounts (niet bedrijfsgebonden). */
  bedrijfId: uuid("bedrijf_id"),
  /** Wie de wijziging deed. Leeg = systeem (bv. migratie of onderhoudsscript). */
  gebruikerId: text("gebruiker_id"),
  tabel: text("tabel").notNull(),
  objectId: text("object_id"),
  /** toegevoegd, gewijzigd, verwijderd of een specifieke gebeurtenis (wachtwoord_gewijzigd). */
  handeling: text("handeling").notNull(),
  /** Per gewijzigd veld: { oud, nieuw }. Geheime velden worden nooit gelogd. */
  wijzigingen: jsonb("wijzigingen").notNull().default({}),
}, (t) => [
  index("activiteit_log_bedrijf_idx").on(t.bedrijfId, t.id),
]);

/* ---------- Stap 2: bestanden ---------- */

/**
 * Een opgeladen bestand. Eén keer opgeslagen; logboekitems, dossiers en
 * documenten verwijzen ernaar via bestand_gebruik, ze kopiëren het niet.
 * De inhoud (sleutel, grootte, controlegetal) is onveranderlijk.
 */
export const bestand = pgTable("bestand", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Plaats in de opslag, door de server gekozen. Bevat nooit de oorspronkelijke naam. */
  opslagSleutel: text("opslag_sleutel").notNull().unique(),
  naam: text("naam").notNull(),
  mimeType: text("mime_type").notNull(),
  grootte: bigint("grootte", { mode: "number" }).notNull(),
  /** SHA-256 van de inhoud, om beschadiging of manipulatie te kunnen vaststellen. */
  sha256: text("sha256").notNull(),
  opgeladenOp: timestamp("opgeladen_op", { withTimezone: true }).notNull().defaultNow(),
  opgeladenDoor: text("opgeladen_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  /** Verwijderd via de gewone functie: enkel gemarkeerd, het bestand blijft bestaan. */
  verwijderdOp: timestamp("verwijderd_op", { withTimezone: true }),
  verwijderdDoor: text("verwijderd_door").references(() => user.id, { onDelete: "restrict" }),
  /** Voor later bewaarbeheer: tijdstip waarop de inhoud fysiek werd gewist. Nu nooit gezet. */
  fysiekVerwijderdOp: timestamp("fysiek_verwijderd_op", { withTimezone: true }),
}, (t) => [
  unique("bestand_id_bedrijf").on(t.id, t.bedrijfId),
  index("bestand_bedrijf_idx").on(t.bedrijfId, t.opgeladenOp),
]);

/**
 * Welk onderdeel gebruikt welk bestand. Zolang een actief gebruik met
 * te_bewaren bestaat, mag het bestand niet verwijderd worden. Een gebruik
 * beëindigen markeert enkel (historiek blijft).
 */
export const bestandGebruik = pgTable("bestand_gebruik", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  bestandId: uuid("bestand_id").notNull(),
  /** Soort onderdeel, bv. "logboekitem", "melding", "document". */
  eigenaarType: text("eigenaar_type").notNull(),
  eigenaarId: text("eigenaar_id").notNull(),
  teBewaren: boolean("te_bewaren").notNull().default(true),
  sinds: timestamp("sinds", { withTimezone: true }).notNull().defaultNow(),
  toegevoegdDoor: text("toegevoegd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  beeindigdOp: timestamp("beeindigd_op", { withTimezone: true }),
  beeindigdDoor: text("beeindigd_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  // Bestand en gebruik horen altijd bij hetzelfde bedrijf.
  foreignKey({ name: "bestand_gebruik_bestand_fk", columns: [t.bestandId, t.bedrijfId], foreignColumns: [bestand.id, bestand.bedrijfId] }).onDelete("restrict"),
  uniqueIndex("bestand_gebruik_een_actief").on(t.bestandId, t.eigenaarType, t.eigenaarId).where(sql`${t.beeindigdOp} is null`),
  index("bestand_gebruik_eigenaar_idx").on(t.bedrijfId, t.eigenaarType, t.eigenaarId),
]);

/* ---------- Stap 3: logboek ---------- */

/**
 * Teller voor leesbare nummers per bedrijf, soort en jaar (bv. LB-2026-0042).
 * Enkel de databank zelf schrijft hierin (functie kis_volgnummer, migratie
 * 0005), zodat twee gelijktijdige invoeren nooit hetzelfde nummer krijgen.
 */
export const nummerTeller = pgTable("nummer_teller", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  soort: text("soort").notNull(),
  jaar: integer("jaar").notNull(),
  laatste: integer("laatste").notNull(),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.soort, t.jaar] })]);

/**
 * Logboekitem: de oorspronkelijke registratie (bronregistratie).
 *
 * - Enkel de titel is verplicht. Tekst, categorie en bijlagen zijn optioneel.
 * - Bijlagen zijn gewone bestanden, gekoppeld via bestand_gebruik
 *   (eigenaar_type "logboekitem"). Geen kopie.
 * - Nummer (jaar + volgnummer) en registratietijdstip zet de databank zelf en
 *   ze kunnen niet meer wijzigen: ze dienen later als herkomstvermelding in
 *   dossiers, ook als het item ooit verdwijnt.
 * - Verwerkingsstatus (nieuw, in verwerking, verwerkt) en archief zijn twee
 *   aparte kenmerken (stap 4). Elke wijziging komt in logboek_gebeurtenis.
 */
export const logboekitem = pgTable("logboekitem", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Registratiejaar (Belgische tijd) en volgnummer binnen dat jaar en bedrijf. Gezet door de databank. */
  jaar: integer("jaar").notNull(),
  volgnummer: integer("volgnummer").notNull(),
  titel: text("titel").notNull(),
  tekst: text("tekst"),
  /**
   * Vertrouwelijk: enkel zichtbaar voor de auteur en voor wie vertrouwelijke
   * logboekitems mag lezen (verwerkers). BESLIST door Rob (2026-12-08): alle
   * items zijn bedrijfsbreed zichtbaar, behalve vertrouwelijke.
   */
  vertrouwelijk: boolean("vertrouwelijk").notNull().default(false),
  /** Code uit de categorielijst van het bedrijf (logboek_categorie, stap 5). */
  categorie: text("categorie"),
  /** Hoe het item binnenkwam: web nu; later app, spraak of import. */
  bronkanaal: text("bronkanaal").notNull().default("web"),
  /** nieuw, in_verwerking, verwerkt. "Verwerkt" = beoordeeld en vervolgstap bepaald, niet: actie uitgevoerd. */
  status: text("status").notNull().default("nieuw"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  /**
   * Laatste activiteit: inhoudelijke wijziging, bijlage, statuswijziging,
   * nieuwe koppeling of herstel uit het archief. Bekijken en archiveren tellen niet.
   */
  laatsteActiviteitOp: timestamp("laatste_activiteit_op", { withTimezone: true }).notNull().defaultNow(),
  /**
   * Stap 4: archief staat los van de verwerkingsstatus. Gearchiveerd = uit de
   * werklijst, maar doorzoekbaar en met behoud van status en koppelingen.
   * Tijdstip en uitvoerder zet de databank (trigger); bij automatische
   * archivering is gearchiveerd_door leeg en het tijdstip het moment waarop de
   * inactiviteitstermijn verstreek.
   */
  gearchiveerdOp: timestamp("gearchiveerd_op", { withTimezone: true }),
  gearchiveerdDoor: text("gearchiveerd_door").references(() => user.id, { onDelete: "restrict" }),
  archiefAutomatisch: boolean("archief_automatisch").notNull().default(false),
  /**
   * Gewone verwijderfunctie (stap 4): enkel een markering, nooit fysiek.
   * Niet mogelijk zolang het item gekoppeld is (de databank weigert het).
   */
  verwijderdOp: timestamp("verwijderd_op", { withTimezone: true }),
  verwijderdDoor: text("verwijderd_door").references(() => user.id, { onDelete: "restrict" }),
  verwijderReden: text("verwijder_reden"),
}, (t) => [
  unique("logboekitem_id_bedrijf").on(t.id, t.bedrijfId),
  unique("logboekitem_nummer").on(t.bedrijfId, t.jaar, t.volgnummer),
  index("logboekitem_bedrijf_idx").on(t.bedrijfId, t.aangemaaktOp),
  index("logboekitem_auteur_idx").on(t.bedrijfId, t.aangemaaktDoor),
  index("logboekitem_inactief_idx").on(t.bedrijfId, t.laatsteActiviteitOp).where(sql`${t.gearchiveerdOp} is null and ${t.verwijderdOp} is null`),
]);

/* ---------- Stap 4: verwerking, archief, koppelingen, instellingen ---------- */

/**
 * Inhoudelijke historiek van een logboekitem: aangemaakt, aangevuld, bijlage,
 * statuswijziging, archivering, herstel, koppeling, verwijdering.
 *
 * - Enkel databanktriggers schrijven hierin (migratie 0008); de app kan lezen,
 *   niet schrijven, wijzigen of wissen. Zo kan geen enkele schermfout de
 *   historiek of de jaarcijfers vervalsen.
 * - status_voor/status_na: verwerkingsstatus vóór en na de gebeurtenis (bij
 *   gebeurtenissen zonder statuswijziging twee keer dezelfde).
 * - Bewust zonder verwijzende sleutel naar het item: de historiek (en dus de
 *   jaarcijfers) moet ook een latere definitieve verwijdering overleven.
 */
export const logboekGebeurtenis = pgTable("logboek_gebeurtenis", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  logboekitemId: uuid("logboekitem_id").notNull(),
  soort: text("soort").notNull(),
  tijdstip: timestamp("tijdstip", { withTimezone: true }).notNull().defaultNow(),
  /** Wie. Leeg = KIS zelf (bv. automatische archivering). */
  door: text("door"),
  statusVoor: text("status_voor").notNull(),
  statusNa: text("status_na").notNull(),
  toelichting: text("toelichting"),
  /** Extra gegevens, bv. gewijzigde velden of het doel van een koppeling. Nooit inhoud. */
  gegevens: jsonb("gegevens").notNull().default({}),
}, (t) => [
  index("logboek_gebeurtenis_item_idx").on(t.bedrijfId, t.logboekitemId, t.id),
  index("logboek_gebeurtenis_tijd_idx").on(t.bedrijfId, t.tijdstip),
]);

/**
 * Koppeling tussen twee onderdelen (fundament laag C), bv. logboekitem →
 * melding of logboekitem → actie. Eén algemene relatie, onbeperkt aantal per
 * item. Ontkoppelen markeert enkel. In stap 4 enkel voorbereid: de
 * doelhoofdstukken bestaan nog niet, dus er is nog geen scherm om te koppelen.
 */
export const koppeling = pgTable("koppeling", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  bronType: text("bron_type").notNull(),
  bronId: text("bron_id").notNull(),
  doelType: text("doel_type").notNull(),
  doelId: text("doel_id").notNull(),
  gekoppeldOp: timestamp("gekoppeld_op", { withTimezone: true }).notNull().defaultNow(),
  gekoppeldDoor: text("gekoppeld_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  ontkoppeldOp: timestamp("ontkoppeld_op", { withTimezone: true }),
  ontkoppeldDoor: text("ontkoppeld_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  uniqueIndex("koppeling_een_actief").on(t.bedrijfId, t.bronType, t.bronId, t.doelType, t.doelId).where(sql`${t.ontkoppeldOp} is null`),
  index("koppeling_bron_idx").on(t.bedrijfId, t.bronType, t.bronId),
  index("koppeling_doel_idx").on(t.bedrijfId, t.doelType, t.doelId),
]);

/** Hoofdstukinstellingen van het logboek per bedrijf. Ontbreekt de rij, dan gelden de standaardwaarden. */
export const logboekInstelling = pgTable("logboek_instelling", {
  bedrijfId: uuid("bedrijf_id").primaryKey().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Automatisch archiveren na zoveel dagen zonder activiteit. Standaard 365. */
  archiefNaDagen: integer("archief_na_dagen").notNull().default(365),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
});

/* ---------- Stap 5: logboekcategorieën per bedrijf ---------- */

/**
 * Categorielijst van het logboek, per bedrijf. Elk nieuw bedrijf krijgt de
 * standaardlijst (databanktrigger). De code is vast en staat in het
 * logboekitem; de naam is enkel weergave en mag wijzigen. Een categorie wordt
 * nooit verwijderd, enkel uitgeschakeld: bestaande items behouden ze.
 */
export const logboekCategorie = pgTable("logboek_categorie", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  code: text("code").notNull(),
  naam: text("naam").notNull(),
  volgorde: integer("volgorde").notNull(),
  actief: boolean("actief").notNull().default(true),
  /** Standaardcategorie van KIS (true) of eigen categorie van het bedrijf. */
  standaard: boolean("standaard").notNull().default(false),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.code] })]);

/* ---------- Stap 5: bedrijfsprofiel deel I ---------- */

/** NACE-codes van het bedrijf (één of meer). Beëindigen markeert enkel. */
export const bedrijfNace = pgTable("bedrijf_nace", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Genormaliseerd, bv. "43.210". */
  code: text("code").notNull(),
  omschrijving: text("omschrijving"),
  hoofdactiviteit: boolean("hoofdactiviteit").notNull().default(false),
  toegevoegdOp: timestamp("toegevoegd_op", { withTimezone: true }).notNull().defaultNow(),
  toegevoegdDoor: text("toegevoegd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  beeindigdOp: timestamp("beeindigd_op", { withTimezone: true }),
  beeindigdDoor: text("beeindigd_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  uniqueIndex("bedrijf_nace_een_actief").on(t.bedrijfId, t.code).where(sql`${t.beeindigdOp} is null`),
  uniqueIndex("bedrijf_nace_een_hoofd").on(t.bedrijfId).where(sql`${t.beeindigdOp} is null and ${t.hoofdactiviteit}`),
]);

/**
 * Organisatie-eenheid: vestiging of afdeling. Een afdeling kan onder een
 * vestiging of een andere afdeling hangen (expliciete boom, nooit afgeleid).
 * Opheffen markeert enkel; de historiek blijft.
 */
export const organisatieEenheid = pgTable("organisatie_eenheid", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** vestiging of afdeling. */
  soort: text("soort").notNull(),
  naam: text("naam").notNull(),
  bovenliggendeId: uuid("bovenliggende_id"),
  adresStraat: text("adres_straat"),
  adresPostcode: text("adres_postcode"),
  adresGemeente: text("adres_gemeente"),
  opmerking: text("opmerking"),
  /* Stap 7: praktische noodgegevens, enkel voor een vestiging (vrije tekst). */
  noodVerzamelplaats: text("nood_verzamelplaats"),
  noodEhbo: text("nood_ehbo"),
  noodNummers: text("nood_nummers"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  opgehevenOp: timestamp("opgeheven_op", { withTimezone: true }),
  opgehevenDoor: text("opgeheven_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  unique("organisatie_eenheid_id_bedrijf").on(t.id, t.bedrijfId),
  foreignKey({ name: "organisatie_eenheid_bovenliggende_fk", columns: [t.bovenliggendeId, t.bedrijfId], foreignColumns: [t.id, t.bedrijfId] }).onDelete("restrict"),
  index("organisatie_eenheid_bedrijf_idx").on(t.bedrijfId, t.soort),
]);

/**
 * Persoon binnen een bedrijf. Eén keer ingevoerd, met of zonder
 * gebruikersaccount. Rollen staan apart (roltoewijzing). Bewust geen
 * gevoelige gegevens (geen rijksregisternummer, geboortedatum, adres).
 */
export const persoon = pgTable("persoon", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  voornaam: text("voornaam").notNull(),
  achternaam: text("achternaam").notNull(),
  /** Functietitel, enkel ter info. Rollen en relaties worden hier nooit uit afgeleid. */
  functie: text("functie"),
  email: text("email"),
  telefoon: text("telefoon"),
  /** Optioneel gekoppeld gebruikersaccount (met toegang tot dit bedrijf). */
  gebruikerId: text("gebruiker_id").references(() => user.id, { onDelete: "restrict" }),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  /** Niet meer actief in het bedrijf (bv. uit dienst). Enkel een markering. */
  inactiefOp: timestamp("inactief_op", { withTimezone: true }),
  inactiefDoor: text("inactief_door").references(() => user.id, { onDelete: "restrict" }),
  /**
   * Rechtstreekse leidinggevende (persoon van hetzelfde bedrijf). Basis voor
   * het organigram. BESLIST door Rob (2026-12-14).
   */
  rapporteertAanId: uuid("rapporteert_aan_id"),
}, (t) => [
  unique("persoon_id_bedrijf").on(t.id, t.bedrijfId),
  foreignKey({ name: "persoon_rapporteert_aan_fk", columns: [t.rapporteertAanId, t.bedrijfId], foreignColumns: [t.id, t.bedrijfId] }).onDelete("restrict"),
  uniqueIndex("persoon_een_account").on(t.bedrijfId, t.gebruikerId).where(sql`${t.gebruikerId} is not null and ${t.inactiefOp} is null`),
  index("persoon_bedrijf_idx").on(t.bedrijfId, t.achternaam),
]);

/**
 * Roltoewijzing: "persoon P vervult rol R (eventueel voor eenheid E) van
 * datum tot datum". Eén persoon kan meerdere rollen hebben. Beëindigen = een
 * einddatum invullen; de historiek blijft.
 */
export const roltoewijzing = pgTable("roltoewijzing", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  persoonId: uuid("persoon_id").notNull(),
  /** Code uit de rollenlijst (src/kern/profiel-regels.ts). */
  rol: text("rol").notNull(),
  /** Verduidelijking; verplicht bij de rol "andere". */
  omschrijving: text("omschrijving"),
  eenheidId: uuid("eenheid_id"),
  van: date("van").notNull(),
  tot: date("tot"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "roltoewijzing_persoon_fk", columns: [t.persoonId, t.bedrijfId], foreignColumns: [persoon.id, persoon.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "roltoewijzing_eenheid_fk", columns: [t.eenheidId, t.bedrijfId], foreignColumns: [organisatieEenheid.id, organisatieEenheid.bedrijfId] }).onDelete("restrict"),
  index("roltoewijzing_persoon_idx").on(t.bedrijfId, t.persoonId),
  index("roltoewijzing_rol_idx").on(t.bedrijfId, t.rol),
]);

/* ---------- Stap 7: bedrijfsprofiel deel II ---------- */

/**
 * Externe organisatie waarmee het bedrijf samenwerkt voor preventie (bv.
 * externe dienst voor preventie en bescherming, verzekeraar arbeidsongevallen).
 * Een wissel van dienst = einddatum op de oude, nieuwe organisatie erbij; de
 * historiek blijft. Nooit verwijderen.
 */
export const externeOrganisatie = pgTable("externe_organisatie", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Code uit EXTERNE_SOORTEN (src/kern/profiel-regels.ts). */
  soort: text("soort").notNull(),
  naam: text("naam").notNull(),
  ondernemingsnummer: text("ondernemingsnummer"),
  adresStraat: text("adres_straat"),
  adresPostcode: text("adres_postcode"),
  adresGemeente: text("adres_gemeente"),
  telefoon: text("telefoon"),
  email: text("email"),
  website: text("website"),
  /** Aansluitings-, klant- of polisnummer. */
  klantnummer: text("klantnummer"),
  opmerking: text("opmerking"),
  van: date("van").notNull(),
  tot: date("tot"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  unique("externe_organisatie_id_bedrijf").on(t.id, t.bedrijfId),
  index("externe_organisatie_bedrijf_idx").on(t.bedrijfId, t.soort),
]);

/**
 * Contactpersoon bij een externe organisatie (bv. preventieadviseur of
 * arbeidsarts van de externe dienst). Geen persoon van het bedrijf: komt niet
 * in het organigram. Enkel werkcontactgegevens.
 */
export const externeContact = pgTable("externe_contact", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  organisatieId: uuid("organisatie_id").notNull(),
  naam: text("naam").notNull(),
  /** Code uit EXTERNE_ROLLEN. */
  rol: text("rol").notNull(),
  /** Verduidelijking (bv. specialisatie); verplicht bij "andere". */
  omschrijving: text("omschrijving"),
  telefoon: text("telefoon"),
  email: text("email"),
  van: date("van").notNull(),
  tot: date("tot"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "externe_contact_organisatie_fk", columns: [t.organisatieId, t.bedrijfId], foreignColumns: [externeOrganisatie.id, externeOrganisatie.bedrijfId] }).onDelete("restrict"),
  index("externe_contact_organisatie_idx").on(t.bedrijfId, t.organisatieId),
]);

/* ---------- Stap 6: documenten en bibliotheek (basis) ---------- */

/**
 * Document: één document van het bedrijf, met een vast nummer (DOC-jaar-volgnr)
 * en één of meer versies. De bibliotheek is een overzicht van alle documenten,
 * geen aparte opslag: een hoofdstuk dat een document toont (bv. het
 * bedrijfsprofiel bij basisdocumenten) toont hetzelfde document.
 *
 * - Titel, soort, omschrijving, herzieningsdatum en vertrouwelijkheid zijn
 *   actuele gegevens (wijzigingen staan in het activiteitenlog).
 * - De inhoud zit uitsluitend in de versies (document_versie).
 * - Vervallen = niet meer geldig (ingetrokken). Enkel een markering; alle
 *   versies blijven raadpleegbaar.
 */
export const document = pgTable("document", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Registratiejaar en volgnummer: gezet door de databank, onveranderlijk. */
  jaar: integer("jaar").notNull(),
  volgnummer: integer("volgnummer").notNull(),
  titel: text("titel").notNull(),
  omschrijving: text("omschrijving"),
  /** Soort document (lijst in src/kern/document-regels.ts), bv. procedure, sjabloon. */
  soort: text("soort").notNull().default("andere"),
  /**
   * Hoofdstuk dat het document beheert en waar het (naast de bibliotheek)
   * getoond wordt: "bibliotheek" (eigen document) of "bedrijfsprofiel"
   * (basisdocument). Latere hoofdstukken (procedures, audit ...) komen erbij.
   */
  hoofdstuk: text("hoofdstuk").notNull().default("bibliotheek"),
  /** Enkel zichtbaar voor wie de bibliotheek beheert (zoals vertrouwelijke logboekitems). */
  vertrouwelijk: boolean("vertrouwelijk").notNull().default(false),
  /** Optionele datum waarop het document herbekeken moet worden (geen wettelijke termijn). */
  herzienTegen: date("herzien_tegen"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  vervallenOp: timestamp("vervallen_op", { withTimezone: true }),
  vervallenDoor: text("vervallen_door").references(() => user.id, { onDelete: "restrict" }),
  vervallenReden: text("vervallen_reden"),
}, (t) => [
  unique("document_id_bedrijf").on(t.id, t.bedrijfId),
  unique("document_nummer").on(t.bedrijfId, t.jaar, t.volgnummer),
  index("document_bedrijf_idx").on(t.bedrijfId, t.soort),
]);

/**
 * Documentversie: de inhoud (één bestand) van een document op een moment.
 *
 * - Versienummer zet de databank (1, 2, 3 ...) en is onveranderlijk.
 * - Status: concept → definitief, of concept → geschrapt. Een definitieve
 *   versie verandert nooit meer (de databank weigert het). De geldende versie
 *   is de hoogste definitieve; oudere definitieve versies zijn "vervangen"
 *   maar blijven raadpleegbaar.
 * - Hoogstens één concept tegelijk per document.
 * - Het bestand wordt niet gekopieerd: bestand_gebruik "document_versie"
 *   houdt het vast zolang de versie bewaard moet worden.
 * - titel_vastgesteld: de documenttitel op het moment dat de versie
 *   definitief werd (historische inhoud).
 */
export const documentVersie = pgTable("document_versie", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  documentId: uuid("document_id").notNull(),
  versienummer: integer("versienummer").notNull(),
  bestandId: uuid("bestand_id").notNull(),
  status: text("status").notNull().default("concept"),
  /** Wat is er gewijzigd tegenover de vorige versie (optioneel). */
  wijziging: text("wijziging"),
  /**
   * Eigen versielabel van de klant (optioneel), bv. "2.1" of "rev. B", naast
   * het automatische versienummer. BESLIST door Rob (2026-12-14).
   */
  versielabel: text("versielabel"),
  titelVastgesteld: text("titel_vastgesteld"),
  /**
   * Stap 7: ondertekening (bv. van de beleidsverklaring). Optioneel, enkel in
   * te vullen zolang de versie een concept is; daarna onveranderlijk.
   */
  ondertekendDoorId: uuid("ondertekend_door_id"),
  ondertekendOp: date("ondertekend_op"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  definitiefOp: timestamp("definitief_op", { withTimezone: true }),
  definitiefDoor: text("definitief_door").references(() => user.id, { onDelete: "restrict" }),
  geschraptOp: timestamp("geschrapt_op", { withTimezone: true }),
  geschraptDoor: text("geschrapt_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "document_versie_document_fk", columns: [t.documentId, t.bedrijfId], foreignColumns: [document.id, document.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "document_versie_bestand_fk", columns: [t.bestandId, t.bedrijfId], foreignColumns: [bestand.id, bestand.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "document_versie_ondertekend_fk", columns: [t.ondertekendDoorId, t.bedrijfId], foreignColumns: [persoon.id, persoon.bedrijfId] }).onDelete("restrict"),
  unique("document_versie_nummer").on(t.documentId, t.versienummer),
  uniqueIndex("document_versie_een_concept").on(t.documentId).where(sql`${t.status} = 'concept'`),
  index("document_versie_document_idx").on(t.bedrijfId, t.documentId),
]);

/**
 * Documentsoorten per bedrijf (stap 6 nazorg). BESLIST door Rob (2026-12-14):
 * op maat van de klant aan te passen, KIS geeft een basislijst mee (trigger op
 * bedrijf). Zoals de logboekcategorieën: vaste code, naam mag wijzigen, nooit
 * verwijderen, enkel uitschakelen. De soort "sjabloon" is nodig voor het
 * tabblad Blanco sjablonen en kan niet uitgeschakeld worden.
 */
export const documentSoort = pgTable("document_soort", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  code: text("code").notNull(),
  naam: text("naam").notNull(),
  volgorde: integer("volgorde").notNull(),
  actief: boolean("actief").notNull().default(true),
  standaard: boolean("standaard").notNull().default(false),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.code] })]);

/* ---------- Vereenvoudigd rechtenmodel (2026-12-14) ---------- */

/**
 * Niveau per gebruiker per module: geen (niet zichtbaar), zien of bewerken.
 * BESLIST door Rob (2026-12-14): twee rollen (admin en gebruiker); een admin
 * heeft automatisch alles, voor een gebruiker bepaalt de admin per module wat
 * hij of zij mag. Per bedrijf en account (niet per toegangsrij), zodat de
 * instellingen een heruitnodiging overleven. Nooit verwijderen: "geen" zetten.
 */
export const toegangModule = pgTable("toegang_module", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  gebruikerId: text("gebruiker_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  moduleSlug: text("module_slug").notNull(),
  niveau: text("niveau").notNull(),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.gebruikerId, t.moduleSlug] })]);

/* ---------- Stap 8: acties, GPP en JAP ---------- */

/**
 * Domeinen voor acties per bedrijf (bv. veiligheid, gezondheid, psychosociaal).
 * Zoals de documentsoorten: KIS geeft een basislijst mee, vaste code, naam
 * aanpasbaar, nooit verwijderen, enkel uitschakelen. Beheer: enkel admin.
 * De lijst is een VOORSTEL en geen wettelijke opsomming.
 */
export const actieDomein = pgTable("actie_domein", {
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  code: text("code").notNull(),
  naam: text("naam").notNull(),
  volgorde: integer("volgorde").notNull(),
  actief: boolean("actief").notNull().default(true),
  standaard: boolean("standaard").notNull().default(false),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.bedrijfId, t.code] })]);

/**
 * Actie: een maatregel of opvolgactie. BESTAAT MAAR ÉÉN KEER. GPP en JAP
 * verwijzen ernaar via planopname; andere hoofdstukken tonen dezelfde rij.
 *
 * - Enkel de titel is verplicht. Zonder verantwoordelijke of deadline is de
 *   planning "onvolledig" (afgeleid, geen apart veld).
 * - Verantwoordelijke = persoon uit het bedrijfsprofiel. Heeft die persoon een
 *   account, dan staat de actie in zijn of haar takenlijst (Mijn taken).
 * - Status: open, in_uitvoering, uitgevoerd, geschrapt (met reden).
 * - Elke wijziging komt in actie_gebeurtenis (enkel triggers schrijven).
 * - Nooit hard verwijderd: "verwijderd_op" enkel voor een vergissing binnen
 *   24 uur zonder koppelingen of planopname (BESLIST door Rob, 14/12/2026).
 */
export const actie = pgTable("actie", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  /** Registratiejaar en volgnummer (ACT-jaar-volgnr): gezet door de databank, onveranderlijk. */
  jaar: integer("jaar").notNull(),
  volgnummer: integer("volgnummer").notNull(),
  titel: text("titel").notNull(),
  omschrijving: text("omschrijving"),
  verantwoordelijkeId: uuid("verantwoordelijke_id"),
  /**
   * Of een andere soort verantwoordelijke (BESLIST Rob, 16/12/2026): een
   * functie (code uit VERANTWOORDELIJKE_FUNCTIES), een afdeling/vestiging of
   * een externe organisatie. Hoogstens één van de vier is ingevuld. Enkel een
   * persoon met een account ziet de actie in Mijn taken.
   */
  verantwoordelijkeFunctie: text("verantwoordelijke_functie"),
  verantwoordelijkeEenheidId: uuid("verantwoordelijke_eenheid_id"),
  verantwoordelijkeExternId: uuid("verantwoordelijke_extern_id"),
  deadline: date("deadline"),
  /**
   * Gepland jaar (BESLIST Rob, 16/12/2026). Zonder manuele keuze volgt het uit
   * de prioriteit: HOOG = startjaar van het GPP, MIDDEL +2, LAAG +4.
   */
  geplandJaar: integer("gepland_jaar"),
  geplandJaarManueel: boolean("gepland_jaar_manueel").notNull().default(false),
  /** Codexboek I-X of "andere" (naast het domein). */
  codexBoek: text("codex_boek"),
  /** Eerste deadline die ooit ingevuld werd (gezet door de databank), om uitstel zichtbaar te maken. */
  eersteDeadline: date("eerste_deadline"),
  /** hoog, middel, laag of leeg. */
  prioriteit: text("prioriteit"),
  eenheidId: uuid("eenheid_id"),
  /** Code uit actie_domein van het bedrijf. */
  domein: text("domein"),
  /** Geraamde middelen (budget, uren, externe hulp), vrije tekst. */
  middelen: text("middelen"),
  status: text("status").notNull().default("open"),
  /** Voortgang in procent (0-100). */
  voortgang: integer("voortgang").notNull().default(0),
  uitgevoerdOp: date("uitgevoerd_op"),
  geschraptReden: text("geschrapt_reden"),
  /**
   * Evaluatie na uitvoering (BESLIST door Rob, 14/12/2026): vrije tekst en
   * of er een vervolg nodig is (een opname in een later JAP of GPP, of een
   * vervolgactie). Uitgevoerd zonder vervolg = afgeleid "doeltreffend"; dat
   * is een afleiding, geen uitdrukkelijk oordeel.
   */
  evaluatie: text("evaluatie"),
  vervolgNodig: boolean("vervolg_nodig").notNull().default(false),
  geevalueerdOp: timestamp("geevalueerd_op", { withTimezone: true }),
  geevalueerdDoor: text("geevalueerd_door").references(() => user.id, { onDelete: "restrict" }),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  verwijderdOp: timestamp("verwijderd_op", { withTimezone: true }),
  verwijderdDoor: text("verwijderd_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  unique("actie_id_bedrijf").on(t.id, t.bedrijfId),
  unique("actie_nummer").on(t.bedrijfId, t.jaar, t.volgnummer),
  foreignKey({ name: "actie_verantwoordelijke_fk", columns: [t.verantwoordelijkeId, t.bedrijfId], foreignColumns: [persoon.id, persoon.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "actie_eenheid_fk", columns: [t.eenheidId, t.bedrijfId], foreignColumns: [organisatieEenheid.id, organisatieEenheid.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "actie_verantw_eenheid_fk", columns: [t.verantwoordelijkeEenheidId, t.bedrijfId], foreignColumns: [organisatieEenheid.id, organisatieEenheid.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "actie_verantw_extern_fk", columns: [t.verantwoordelijkeExternId, t.bedrijfId], foreignColumns: [externeOrganisatie.id, externeOrganisatie.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "actie_domein_fk", columns: [t.bedrijfId, t.domein], foreignColumns: [actieDomein.bedrijfId, actieDomein.code] }).onDelete("restrict"),
  index("actie_bedrijf_idx").on(t.bedrijfId, t.status, t.deadline),
  index("actie_verantwoordelijke_idx").on(t.bedrijfId, t.verantwoordelijkeId),
]);

/**
 * Historiek van een actie: aangemaakt, gewijzigd (welke velden, oud en nieuw),
 * opgenomen in of gehaald uit een plan, gekoppeld of ontkoppeld. Enkel
 * databanktriggers schrijven hierin; onveranderlijk.
 */
export const actieGebeurtenis = pgTable("actie_gebeurtenis", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  actieId: uuid("actie_id").notNull(),
  soort: text("soort").notNull(),
  tijdstip: timestamp("tijdstip", { withTimezone: true }).notNull().defaultNow(),
  door: text("door"),
  /** Korte notitie bij de wijziging, bv. een voortgangsupdate. */
  toelichting: text("toelichting"),
  gegevens: jsonb("gegevens").notNull().default({}),
}, (t) => [index("actie_gebeurtenis_actie_idx").on(t.bedrijfId, t.actieId, t.id)]);

/**
 * Vaste bronvermelding: wat er gemeld werd op het moment dat een bron (nu een
 * logboekitem) aan de actie gekoppeld werd. Historische inhoud, geen kopie
 * die meeloopt. Blijft bestaan als het logboekitem later verdwijnt.
 */
export const actieBron = pgTable("actie_bron", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  actieId: uuid("actie_id").notNull(),
  koppelingId: uuid("koppeling_id").notNull().references(() => koppeling.id, { onDelete: "restrict" }),
  bronType: text("bron_type").notNull(),
  bronId: text("bron_id").notNull(),
  bronNummer: text("bron_nummer").notNull(),
  bronTitel: text("bron_titel").notNull(),
  bronTekst: text("bron_tekst"),
  bronAuteur: text("bron_auteur"),
  bronGeregistreerdOp: timestamp("bron_geregistreerd_op", { withTimezone: true }).notNull(),
  /** Vertrouwelijke bron: titel en tekst enkel voor wie vertrouwelijke gegevens mag zien. */
  vertrouwelijk: boolean("vertrouwelijk").notNull().default(false),
  vastgelegdOp: timestamp("vastgelegd_op", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: "actie_bron_actie_fk", columns: [t.actieId, t.bedrijfId], foreignColumns: [actie.id, actie.bedrijfId] }).onDelete("restrict"),
  index("actie_bron_actie_idx").on(t.bedrijfId, t.actieId),
]);

/**
 * Plan: globaal preventieplan (GPP, periode van jaar tot jaar) of
 * jaaractieplan (JAP, één jaar, optioneel bij een GPP). De periode legt KIS
 * niet op (TE VALIDEREN: Codex boek I titel 2). Hoogstens één GPP per periode
 * (geen overlap) en één JAP per jaar.
 */
export const plan = pgTable("plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  soort: text("soort").notNull(),
  beginjaar: integer("beginjaar").notNull(),
  eindjaar: integer("eindjaar").notNull(),
  titel: text("titel").notNull(),
  /** Inleiding: doelstellingen, prioriteiten (vrije tekst). */
  inleiding: text("inleiding"),
  gppId: uuid("gpp_id"),
  /** Rollend GPP: het GPP dat door dit GPP geactualiseerd (vervangen) wordt. */
  vorigGppId: uuid("vorig_gpp_id"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  unique("plan_id_bedrijf").on(t.id, t.bedrijfId),
  foreignKey({ name: "plan_gpp_fk", columns: [t.gppId, t.bedrijfId], foreignColumns: [t.id, t.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "plan_vorig_gpp_fk", columns: [t.vorigGppId, t.bedrijfId], foreignColumns: [t.id, t.bedrijfId] }).onDelete("restrict"),
  uniqueIndex("plan_een_opvolger").on(t.vorigGppId).where(sql`${t.vorigGppId} is not null`),
  uniqueIndex("plan_een_jap_per_jaar").on(t.bedrijfId, t.beginjaar).where(sql`${t.soort} = 'jap'`),
  index("plan_bedrijf_idx").on(t.bedrijfId, t.soort, t.beginjaar),
]);

/**
 * Planopname: "actie A staat in plan P". Een verwijzing, geen kopie. Uit het
 * plan halen = markering (historiek blijft). Eén actie kan in een GPP én in
 * een of meer JAP's staan.
 */
export const planopname = pgTable("planopname", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  planId: uuid("plan_id").notNull(),
  actieId: uuid("actie_id").notNull(),
  opgenomenOp: timestamp("opgenomen_op", { withTimezone: true }).notNull().defaultNow(),
  opgenomenDoor: text("opgenomen_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  verwijderdOp: timestamp("verwijderd_op", { withTimezone: true }),
  verwijderdDoor: text("verwijderd_door").references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "planopname_plan_fk", columns: [t.planId, t.bedrijfId], foreignColumns: [plan.id, plan.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "planopname_actie_fk", columns: [t.actieId, t.bedrijfId], foreignColumns: [actie.id, actie.bedrijfId] }).onDelete("restrict"),
  uniqueIndex("planopname_een_actief").on(t.planId, t.actieId).where(sql`${t.verwijderdOp} is null`),
  index("planopname_actie_idx").on(t.bedrijfId, t.actieId),
]);

/**
 * Vaststelling van een plan (bv. na advies van het overlegorgaan): datum,
 * vrije vermelding en een vaste momentopname van het plan en zijn acties.
 * Onveranderlijk. Zonder vaststelling is een plan "Concept – niet bevestigd"
 * (BESLIST door Rob, 14/12/2026).
 */
export const planVaststelling = pgTable("plan_vaststelling", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  planId: uuid("plan_id").notNull(),
  versie: integer("versie").notNull(),
  vastgesteldOp: date("vastgesteld_op").notNull(),
  /** Vrije vermelding, bv. "na advies comité PBW van 12/01". Geen wettelijke regel. */
  vermelding: text("vermelding"),
  momentopname: jsonb("momentopname").notNull(),
  geregistreerdOp: timestamp("geregistreerd_op", { withTimezone: true }).notNull().defaultNow(),
  geregistreerdDoor: text("geregistreerd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "plan_vaststelling_plan_fk", columns: [t.planId, t.bedrijfId], foreignColumns: [plan.id, plan.bedrijfId] }).onDelete("restrict"),
  unique("plan_vaststelling_versie").on(t.planId, t.versie),
]);

/* ---------- Interne audit: compliance audit (BESLIST Rob, 16/12/2026) ---------- */

/**
 * Centrale checklijst (KIS-sjabloon), beheerd door de KIS-beheerder, voor alle
 * bedrijven dezelfde. Versies: een gepubliceerde versie wijzigt niet meer; een
 * nieuwe versie geldt voor de volgende audit. Geen bedrijf_id: platformgegeven.
 */
export const checklijstVersie = pgTable("checklijst_versie", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Soort audit: nu enkel "compliance" (later VCA, FOD compliance). */
  soort: text("soort").notNull(),
  versie: integer("versie").notNull(),
  titel: text("titel").notNull(),
  toelichting: text("toelichting"),
  /** concept of gepubliceerd. */
  status: text("status").notNull().default("concept"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  /** Account-id van de KIS-beheerder (geen verwijzing: platformgegeven, los van accounts). */
  aangemaaktDoor: text("aangemaakt_door"),
  gepubliceerdOp: timestamp("gepubliceerd_op", { withTimezone: true }),
  gepubliceerdDoor: text("gepubliceerd_door"),
}, (t) => [
  unique("checklijst_versie_nummer").on(t.soort, t.versie),
  uniqueIndex("checklijst_een_concept").on(t.soort).where(sql`${t.status} = 'concept'`),
]);

/**
 * Eis in een versie van de checklijst. De code blijft dezelfde over versies
 * heen (zo herkent een volgende audit "dezelfde eis").
 */
export const checklijstEis = pgTable("checklijst_eis", {
  id: uuid("id").primaryKey().defaultRandom(),
  versieId: uuid("versie_id").notNull().references(() => checklijstVersie.id, { onDelete: "restrict" }),
  code: text("code").notNull(),
  /** Codexboek I-X of "andere". */
  boek: text("boek").notNull(),
  /** Verwijzing naar de regelgeving, bv. "I.2-8" (vrije tekst, te valideren). */
  verwijzing: text("verwijzing"),
  categorie: text("categorie").notNull(),
  eis: text("eis").notNull(),
  /** Voorstel voor de titel van een actie bij NOK. */
  actieTitel: text("actie_titel"),
  /** Toelichting/aanbeveling, voorstel voor de omschrijving van de actie. */
  actieToelichting: text("actie_toelichting"),
  volgorde: integer("volgorde").notNull().default(0),
}, (t) => [
  unique("checklijst_eis_code").on(t.versieId, t.code),
  index("checklijst_eis_versie_idx").on(t.versieId, t.volgorde),
]);

/** Eigen eisen van een bedrijf (admin), bv. klantvereisten of eigen beleid. BESLIST Rob: nu al. */
export const auditEigenEis = pgTable("audit_eigen_eis", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  soort: text("soort").notNull().default("compliance"),
  boek: text("boek").notNull(),
  verwijzing: text("verwijzing"),
  categorie: text("categorie").notNull(),
  eis: text("eis").notNull(),
  actieTitel: text("actie_titel"),
  actieToelichting: text("actie_toelichting"),
  volgorde: integer("volgorde").notNull().default(0),
  actief: boolean("actief").notNull().default(true),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [index("audit_eigen_eis_bedrijf_idx").on(t.bedrijfId, t.soort, t.volgorde)]);

/**
 * Audit: cyclus concept -> geopend -> afgesloten. Afsluiten bevriest de inhoud
 * (momentopname in audit_afsluiting) en maakt één nieuw concept aan.
 * Heropenen kan (BESLIST Rob): opnieuw afsluiten geeft een nieuwe versie met nieuwe datum.
 */
export const audit = pgTable("audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull().references(() => bedrijf.id, { onDelete: "restrict" }),
  soort: text("soort").notNull().default("compliance"),
  jaar: integer("jaar").notNull(),
  volgnummer: integer("volgnummer").notNull(),
  titel: text("titel").notNull(),
  status: text("status").notNull().default("concept"),
  checklijstVersieId: uuid("checklijst_versie_id").references(() => checklijstVersie.id, { onDelete: "restrict" }),
  vorigeAuditId: uuid("vorige_audit_id"),
  /** Wie de audit uitvoert (vrije tekst: personen, externe adviseur). */
  auditoren: text("auditoren"),
  /** Omvang: vestigingen, activiteiten, opmerkingen. */
  omvang: text("omvang"),
  gppId: uuid("gpp_id"),
  japId: uuid("jap_id"),
  geopendOp: timestamp("geopend_op", { withTimezone: true }),
  geopendDoor: text("geopend_door").references(() => user.id, { onDelete: "restrict" }),
  /** Datum van de (laatste) afsluiting. */
  afgeslotenOp: date("afgesloten_op"),
  afgeslotenDoor: text("afgesloten_door").references(() => user.id, { onDelete: "restrict" }),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  unique("audit_id_bedrijf").on(t.id, t.bedrijfId),
  unique("audit_nummer").on(t.bedrijfId, t.jaar, t.volgnummer),
  foreignKey({ name: "audit_vorige_fk", columns: [t.vorigeAuditId, t.bedrijfId], foreignColumns: [t.id, t.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "audit_gpp_fk", columns: [t.gppId, t.bedrijfId], foreignColumns: [plan.id, plan.bedrijfId] }).onDelete("restrict"),
  foreignKey({ name: "audit_jap_fk", columns: [t.japId, t.bedrijfId], foreignColumns: [plan.id, plan.bedrijfId] }).onDelete("restrict"),
  uniqueIndex("audit_een_concept").on(t.bedrijfId, t.soort).where(sql`${t.status} = 'concept'`),
  uniqueIndex("audit_een_geopend").on(t.bedrijfId, t.soort).where(sql`${t.status} = 'geopend'`),
  uniqueIndex("audit_een_opvolger").on(t.vorigeAuditId).where(sql`${t.vorigeAuditId} is not null`),
]);

/**
 * Eén eis in een audit, met de tekst zoals ze toen was (geen verwijzing die
 * meeloopt) en de beoordeling. Herkomst: checklijst, eigen eis of vrije
 * vaststelling ("buiten de checklijst").
 */
export const auditVraag = pgTable("audit_vraag", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  auditId: uuid("audit_id").notNull(),
  herkomst: text("herkomst").notNull(),
  /** Sleutel om dezelfde eis in een volgende audit te herkennen: code, E:id of V:id. */
  sleutel: text("sleutel").notNull(),
  boek: text("boek").notNull(),
  verwijzing: text("verwijzing"),
  categorie: text("categorie").notNull(),
  eis: text("eis").notNull(),
  actieTitel: text("actie_titel"),
  actieToelichting: text("actie_toelichting"),
  volgorde: integer("volgorde").notNull().default(0),
  /** Niet meer in de checklijst (of eigen eis uitgeschakeld): ter info, niet te beoordelen. */
  vervallen: boolean("vervallen").notNull().default(false),
  /** Nieuw ten opzichte van de vorige audit. */
  nieuw: boolean("nieuw").notNull().default(false),
  resultaat: text("resultaat"),
  vaststelling: text("vaststelling"),
  beoordeeldOp: timestamp("beoordeeld_op", { withTimezone: true }),
  beoordeeldDoor: text("beoordeeld_door").references(() => user.id, { onDelete: "restrict" }),
  vorigResultaat: text("vorig_resultaat"),
  vorigeVaststelling: text("vorige_vaststelling"),
  vorigeVraagId: uuid("vorige_vraag_id"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("audit_vraag_id_bedrijf").on(t.id, t.bedrijfId),
  unique("audit_vraag_sleutel").on(t.auditId, t.sleutel),
  foreignKey({ name: "audit_vraag_audit_fk", columns: [t.auditId, t.bedrijfId], foreignColumns: [audit.id, audit.bedrijfId] }).onDelete("restrict"),
  index("audit_vraag_audit_idx").on(t.bedrijfId, t.auditId, t.volgorde),
]);

/** Afsluiting van een audit: datum, vermelding en vaste momentopname. Onveranderlijk. */
export const auditAfsluiting = pgTable("audit_afsluiting", {
  id: uuid("id").primaryKey().defaultRandom(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  auditId: uuid("audit_id").notNull(),
  versie: integer("versie").notNull(),
  afgeslotenOp: date("afgesloten_op").notNull(),
  vermelding: text("vermelding"),
  momentopname: jsonb("momentopname").notNull(),
  geregistreerdOp: timestamp("geregistreerd_op", { withTimezone: true }).notNull().defaultNow(),
  geregistreerdDoor: text("geregistreerd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
}, (t) => [
  foreignKey({ name: "audit_afsluiting_audit_fk", columns: [t.auditId, t.bedrijfId], foreignColumns: [audit.id, audit.bedrijfId] }).onDelete("restrict"),
  unique("audit_afsluiting_versie").on(t.auditId, t.versie),
]);

/** Historiek van een audit (enkel via triggers): status, beoordelingen, heropenen met reden. */
export const auditGebeurtenis = pgTable("audit_gebeurtenis", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  bedrijfId: uuid("bedrijf_id").notNull(),
  auditId: uuid("audit_id").notNull(),
  soort: text("soort").notNull(),
  tijdstip: timestamp("tijdstip", { withTimezone: true }).notNull().defaultNow(),
  door: text("door"),
  toelichting: text("toelichting"),
  gegevens: jsonb("gegevens").notNull().default({}),
}, (t) => [index("audit_gebeurtenis_audit_idx").on(t.bedrijfId, t.auditId, t.id)]);
