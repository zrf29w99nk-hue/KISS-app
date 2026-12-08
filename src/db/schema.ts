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
  bigint, boolean, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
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
 * - Verwerkingsstatus staat er al in (altijd "nieuw" in stap 3). Wijzigen van
 *   status, archivering, koppelingen en gebeurtenissenhistoriek volgen in stap 4.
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
  /** Code uit de categorielijst (src/kern/logboek.ts). Beheer per bedrijf volgt in stap 4. */
  categorie: text("categorie"),
  /** Hoe het item binnenkwam: web nu; later app, spraak of import. */
  bronkanaal: text("bronkanaal").notNull().default("web"),
  /** nieuw, in_verwerking, verwerkt. Wijzigen kan vanaf stap 4. */
  status: text("status").notNull().default("nieuw"),
  aangemaaktOp: timestamp("aangemaakt_op", { withTimezone: true }).notNull().defaultNow(),
  aangemaaktDoor: text("aangemaakt_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  gewijzigdOp: timestamp("gewijzigd_op", { withTimezone: true }).notNull().defaultNow(),
  gewijzigdDoor: text("gewijzigd_door").notNull().references(() => user.id, { onDelete: "restrict" }),
  /** Laatste inhoudelijke activiteit (bekijken telt niet). Basis voor archivering in stap 4. */
  laatsteActiviteitOp: timestamp("laatste_activiteit_op", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("logboekitem_id_bedrijf").on(t.id, t.bedrijfId),
  unique("logboekitem_nummer").on(t.bedrijfId, t.jaar, t.volgnummer),
  index("logboekitem_bedrijf_idx").on(t.bedrijfId, t.aangemaaktOp),
  index("logboekitem_auteur_idx").on(t.bedrijfId, t.aangemaaktDoor),
]);
