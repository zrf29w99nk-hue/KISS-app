CREATE TABLE "actie" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"jaar" integer NOT NULL,
	"volgnummer" integer NOT NULL,
	"titel" text NOT NULL,
	"omschrijving" text,
	"verantwoordelijke_id" uuid,
	"deadline" date,
	"eerste_deadline" date,
	"prioriteit" text,
	"eenheid_id" uuid,
	"domein" text,
	"middelen" text,
	"status" text DEFAULT 'open' NOT NULL,
	"voortgang" integer DEFAULT 0 NOT NULL,
	"uitgevoerd_op" date,
	"geschrapt_reden" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	"verwijderd_op" timestamp with time zone,
	"verwijderd_door" text,
	CONSTRAINT "actie_id_bedrijf" UNIQUE("id","bedrijf_id"),
	CONSTRAINT "actie_nummer" UNIQUE("bedrijf_id","jaar","volgnummer")
);
--> statement-breakpoint
CREATE TABLE "actie_bron" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"actie_id" uuid NOT NULL,
	"koppeling_id" uuid NOT NULL,
	"bron_type" text NOT NULL,
	"bron_id" text NOT NULL,
	"bron_nummer" text NOT NULL,
	"bron_titel" text NOT NULL,
	"bron_tekst" text,
	"bron_auteur" text,
	"bron_geregistreerd_op" timestamp with time zone NOT NULL,
	"vertrouwelijk" boolean DEFAULT false NOT NULL,
	"vastgelegd_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "actie_domein" (
	"bedrijf_id" uuid NOT NULL,
	"code" text NOT NULL,
	"naam" text NOT NULL,
	"volgorde" integer NOT NULL,
	"actief" boolean DEFAULT true NOT NULL,
	"standaard" boolean DEFAULT false NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	CONSTRAINT "actie_domein_bedrijf_id_code_pk" PRIMARY KEY("bedrijf_id","code")
);
--> statement-breakpoint
CREATE TABLE "actie_gebeurtenis" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "actie_gebeurtenis_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"bedrijf_id" uuid NOT NULL,
	"actie_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"tijdstip" timestamp with time zone DEFAULT now() NOT NULL,
	"door" text,
	"toelichting" text,
	"gegevens" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"beginjaar" integer NOT NULL,
	"eindjaar" integer NOT NULL,
	"titel" text NOT NULL,
	"inleiding" text,
	"gpp_id" uuid,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	CONSTRAINT "plan_id_bedrijf" UNIQUE("id","bedrijf_id")
);
--> statement-breakpoint
CREATE TABLE "plan_vaststelling" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"versie" integer NOT NULL,
	"vastgesteld_op" date NOT NULL,
	"vermelding" text,
	"momentopname" jsonb NOT NULL,
	"geregistreerd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"geregistreerd_door" text NOT NULL,
	CONSTRAINT "plan_vaststelling_versie" UNIQUE("plan_id","versie")
);
--> statement-breakpoint
CREATE TABLE "planopname" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"actie_id" uuid NOT NULL,
	"opgenomen_op" timestamp with time zone DEFAULT now() NOT NULL,
	"opgenomen_door" text NOT NULL,
	"verwijderd_op" timestamp with time zone,
	"verwijderd_door" text
);
--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_verwijderd_door_auth_user_id_fk" FOREIGN KEY ("verwijderd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_verantwoordelijke_fk" FOREIGN KEY ("verantwoordelijke_id","bedrijf_id") REFERENCES "public"."persoon"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_eenheid_fk" FOREIGN KEY ("eenheid_id","bedrijf_id") REFERENCES "public"."organisatie_eenheid"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie" ADD CONSTRAINT "actie_domein_fk" FOREIGN KEY ("bedrijf_id","domein") REFERENCES "public"."actie_domein"("bedrijf_id","code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie_bron" ADD CONSTRAINT "actie_bron_koppeling_id_koppeling_id_fk" FOREIGN KEY ("koppeling_id") REFERENCES "public"."koppeling"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie_bron" ADD CONSTRAINT "actie_bron_actie_fk" FOREIGN KEY ("actie_id","bedrijf_id") REFERENCES "public"."actie"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie_domein" ADD CONSTRAINT "actie_domein_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie_domein" ADD CONSTRAINT "actie_domein_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actie_domein" ADD CONSTRAINT "actie_domein_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_gpp_fk" FOREIGN KEY ("gpp_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_vaststelling" ADD CONSTRAINT "plan_vaststelling_geregistreerd_door_auth_user_id_fk" FOREIGN KEY ("geregistreerd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_vaststelling" ADD CONSTRAINT "plan_vaststelling_plan_fk" FOREIGN KEY ("plan_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planopname" ADD CONSTRAINT "planopname_opgenomen_door_auth_user_id_fk" FOREIGN KEY ("opgenomen_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planopname" ADD CONSTRAINT "planopname_verwijderd_door_auth_user_id_fk" FOREIGN KEY ("verwijderd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planopname" ADD CONSTRAINT "planopname_plan_fk" FOREIGN KEY ("plan_id","bedrijf_id") REFERENCES "public"."plan"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planopname" ADD CONSTRAINT "planopname_actie_fk" FOREIGN KEY ("actie_id","bedrijf_id") REFERENCES "public"."actie"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actie_bedrijf_idx" ON "actie" USING btree ("bedrijf_id","status","deadline");--> statement-breakpoint
CREATE INDEX "actie_verantwoordelijke_idx" ON "actie" USING btree ("bedrijf_id","verantwoordelijke_id");--> statement-breakpoint
CREATE INDEX "actie_bron_actie_idx" ON "actie_bron" USING btree ("bedrijf_id","actie_id");--> statement-breakpoint
CREATE INDEX "actie_gebeurtenis_actie_idx" ON "actie_gebeurtenis" USING btree ("bedrijf_id","actie_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_een_jap_per_jaar" ON "plan" USING btree ("bedrijf_id","beginjaar") WHERE "plan"."soort" = 'jap';--> statement-breakpoint
CREATE INDEX "plan_bedrijf_idx" ON "plan" USING btree ("bedrijf_id","soort","beginjaar");--> statement-breakpoint
CREATE UNIQUE INDEX "planopname_een_actief" ON "planopname" USING btree ("plan_id","actie_id") WHERE "planopname"."verwijderd_op" is null;--> statement-breakpoint
CREATE INDEX "planopname_actie_idx" ON "planopname" USING btree ("bedrijf_id","actie_id");