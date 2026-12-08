CREATE TABLE "koppeling" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"bron_type" text NOT NULL,
	"bron_id" text NOT NULL,
	"doel_type" text NOT NULL,
	"doel_id" text NOT NULL,
	"gekoppeld_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gekoppeld_door" text NOT NULL,
	"ontkoppeld_op" timestamp with time zone,
	"ontkoppeld_door" text
);
--> statement-breakpoint
CREATE TABLE "logboek_gebeurtenis" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "logboek_gebeurtenis_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"bedrijf_id" uuid NOT NULL,
	"logboekitem_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"tijdstip" timestamp with time zone DEFAULT now() NOT NULL,
	"door" text,
	"status_voor" text NOT NULL,
	"status_na" text NOT NULL,
	"toelichting" text,
	"gegevens" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "logboek_instelling" (
	"bedrijf_id" uuid PRIMARY KEY NOT NULL,
	"archief_na_dagen" integer DEFAULT 365 NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "gearchiveerd_op" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "gearchiveerd_door" text;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "archief_automatisch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "verwijderd_op" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "verwijderd_door" text;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD COLUMN "verwijder_reden" text;--> statement-breakpoint
ALTER TABLE "koppeling" ADD CONSTRAINT "koppeling_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koppeling" ADD CONSTRAINT "koppeling_gekoppeld_door_auth_user_id_fk" FOREIGN KEY ("gekoppeld_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koppeling" ADD CONSTRAINT "koppeling_ontkoppeld_door_auth_user_id_fk" FOREIGN KEY ("ontkoppeld_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboek_instelling" ADD CONSTRAINT "logboek_instelling_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboek_instelling" ADD CONSTRAINT "logboek_instelling_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "koppeling_een_actief" ON "koppeling" USING btree ("bedrijf_id","bron_type","bron_id","doel_type","doel_id") WHERE "koppeling"."ontkoppeld_op" is null;--> statement-breakpoint
CREATE INDEX "koppeling_bron_idx" ON "koppeling" USING btree ("bedrijf_id","bron_type","bron_id");--> statement-breakpoint
CREATE INDEX "koppeling_doel_idx" ON "koppeling" USING btree ("bedrijf_id","doel_type","doel_id");--> statement-breakpoint
CREATE INDEX "logboek_gebeurtenis_item_idx" ON "logboek_gebeurtenis" USING btree ("bedrijf_id","logboekitem_id","id");--> statement-breakpoint
CREATE INDEX "logboek_gebeurtenis_tijd_idx" ON "logboek_gebeurtenis" USING btree ("bedrijf_id","tijdstip");--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_gearchiveerd_door_auth_user_id_fk" FOREIGN KEY ("gearchiveerd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_verwijderd_door_auth_user_id_fk" FOREIGN KEY ("verwijderd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "logboekitem_inactief_idx" ON "logboekitem" USING btree ("bedrijf_id","laatste_activiteit_op") WHERE "logboekitem"."gearchiveerd_op" is null and "logboekitem"."verwijderd_op" is null;