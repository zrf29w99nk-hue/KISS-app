CREATE TABLE "audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"soort" text DEFAULT 'compliance' NOT NULL,
	"jaar" integer NOT NULL,
	"volgnummer" integer NOT NULL,
	"titel" text NOT NULL,
	"status" text DEFAULT 'concept' NOT NULL,
	"checklijst_versie_id" uuid,
	"vorige_audit_id" uuid,
	"auditoren" text,
	"omvang" text,
	"gpp_id" uuid,
	"jap_id" uuid,
	"geopend_op" timestamp with time zone,
	"geopend_door" text,
	"afgesloten_op" date,
	"afgesloten_door" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	CONSTRAINT "audit_id_bedrijf" UNIQUE("id","bedrijf_id"),
	CONSTRAINT "audit_nummer" UNIQUE("bedrijf_id","jaar","volgnummer")
);
--> statement-breakpoint
CREATE TABLE "audit_afsluiting" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"versie" integer NOT NULL,
	"afgesloten_op" date NOT NULL,
	"vermelding" text,
	"momentopname" jsonb NOT NULL,
	"geregistreerd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"geregistreerd_door" text NOT NULL,
	CONSTRAINT "audit_afsluiting_versie" UNIQUE("audit_id","versie")
);
--> statement-breakpoint
CREATE TABLE "audit_eigen_eis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"soort" text DEFAULT 'compliance' NOT NULL,
	"boek" text NOT NULL,
	"verwijzing" text,
	"categorie" text NOT NULL,
	"eis" text NOT NULL,
	"actie_titel" text,
	"actie_toelichting" text,
	"volgorde" integer DEFAULT 0 NOT NULL,
	"actief" boolean DEFAULT true NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_gebeurtenis" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_gebeurtenis_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"bedrijf_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"tijdstip" timestamp with time zone DEFAULT now() NOT NULL,
	"door" text,
	"toelichting" text,
	"gegevens" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_vraag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"herkomst" text NOT NULL,
	"sleutel" text NOT NULL,
	"boek" text NOT NULL,
	"verwijzing" text,
	"categorie" text NOT NULL,
	"eis" text NOT NULL,
	"actie_titel" text,
	"actie_toelichting" text,
	"volgorde" integer DEFAULT 0 NOT NULL,
	"vervallen" boolean DEFAULT false NOT NULL,
	"nieuw" boolean DEFAULT false NOT NULL,
	"resultaat" text,
	"vaststelling" text,
	"beoordeeld_op" timestamp with time zone,
	"beoordeeld_door" text,
	"vorig_resultaat" text,
	"vorige_vaststelling" text,
	"vorige_vraag_id" uuid,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_vraag_id_bedrijf" UNIQUE("id","bedrijf_id"),
	CONSTRAINT "audit_vraag_sleutel" UNIQUE("audit_id","sleutel")
);
--> statement-breakpoint
CREATE TABLE "checklijst_eis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"versie_id" uuid NOT NULL,
	"code" text NOT NULL,
	"boek" text NOT NULL,
	"verwijzing" text,
	"categorie" text NOT NULL,
	"eis" text NOT NULL,
	"actie_titel" text,
	"actie_toelichting" text,
	"volgorde" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "checklijst_eis_code" UNIQUE("versie_id","code")
);
--> statement-breakpoint
CREATE TABLE "checklijst_versie" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"soort" text NOT NULL,
	"versie" integer NOT NULL,
	"titel" text NOT NULL,
	"toelichting" text,
	"status" text DEFAULT 'concept' NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text,
	"gepubliceerd_op" timestamp with time zone,
	"gepubliceerd_door" text,
	CONSTRAINT "checklijst_versie_nummer" UNIQUE("soort","versie")
);
--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_checklijst_versie_id_checklijst_versie_id_fk" FOREIGN KEY ("checklijst_versie_id") REFERENCES "public"."checklijst_versie"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_geopend_door_auth_user_id_fk" FOREIGN KEY ("geopend_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_afgesloten_door_auth_user_id_fk" FOREIGN KEY ("afgesloten_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_vorige_fk" FOREIGN KEY ("vorige_audit_id","bedrijf_id") REFERENCES "public"."audit"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_gpp_fk" FOREIGN KEY ("gpp_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_jap_fk" FOREIGN KEY ("jap_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_afsluiting" ADD CONSTRAINT "audit_afsluiting_geregistreerd_door_auth_user_id_fk" FOREIGN KEY ("geregistreerd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_afsluiting" ADD CONSTRAINT "audit_afsluiting_audit_fk" FOREIGN KEY ("audit_id","bedrijf_id") REFERENCES "public"."audit"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_eigen_eis" ADD CONSTRAINT "audit_eigen_eis_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_eigen_eis" ADD CONSTRAINT "audit_eigen_eis_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_eigen_eis" ADD CONSTRAINT "audit_eigen_eis_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_vraag" ADD CONSTRAINT "audit_vraag_beoordeeld_door_auth_user_id_fk" FOREIGN KEY ("beoordeeld_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_vraag" ADD CONSTRAINT "audit_vraag_audit_fk" FOREIGN KEY ("audit_id","bedrijf_id") REFERENCES "public"."audit"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklijst_eis" ADD CONSTRAINT "checklijst_eis_versie_id_checklijst_versie_id_fk" FOREIGN KEY ("versie_id") REFERENCES "public"."checklijst_versie"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_een_concept" ON "audit" USING btree ("bedrijf_id","soort") WHERE "audit"."status" = 'concept';--> statement-breakpoint
CREATE UNIQUE INDEX "audit_een_geopend" ON "audit" USING btree ("bedrijf_id","soort") WHERE "audit"."status" = 'geopend';--> statement-breakpoint
CREATE UNIQUE INDEX "audit_een_opvolger" ON "audit" USING btree ("vorige_audit_id") WHERE "audit"."vorige_audit_id" is not null;--> statement-breakpoint
CREATE INDEX "audit_eigen_eis_bedrijf_idx" ON "audit_eigen_eis" USING btree ("bedrijf_id","soort","volgorde");--> statement-breakpoint
CREATE INDEX "audit_gebeurtenis_audit_idx" ON "audit_gebeurtenis" USING btree ("bedrijf_id","audit_id","id");--> statement-breakpoint
CREATE INDEX "audit_vraag_audit_idx" ON "audit_vraag" USING btree ("bedrijf_id","audit_id","volgorde");--> statement-breakpoint
CREATE INDEX "checklijst_eis_versie_idx" ON "checklijst_eis" USING btree ("versie_id","volgorde");--> statement-breakpoint
CREATE UNIQUE INDEX "checklijst_een_concept" ON "checklijst_versie" USING btree ("soort") WHERE "checklijst_versie"."status" = 'concept';