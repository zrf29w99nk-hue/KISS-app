CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"jaar" integer NOT NULL,
	"volgnummer" integer NOT NULL,
	"titel" text NOT NULL,
	"omschrijving" text,
	"soort" text DEFAULT 'andere' NOT NULL,
	"hoofdstuk" text DEFAULT 'bibliotheek' NOT NULL,
	"vertrouwelijk" boolean DEFAULT false NOT NULL,
	"herzien_tegen" date,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	"vervallen_op" timestamp with time zone,
	"vervallen_door" text,
	"vervallen_reden" text,
	CONSTRAINT "document_id_bedrijf" UNIQUE("id","bedrijf_id"),
	CONSTRAINT "document_nummer" UNIQUE("bedrijf_id","jaar","volgnummer")
);
--> statement-breakpoint
CREATE TABLE "document_versie" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"versienummer" integer NOT NULL,
	"bestand_id" uuid NOT NULL,
	"status" text DEFAULT 'concept' NOT NULL,
	"wijziging" text,
	"titel_vastgesteld" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"definitief_op" timestamp with time zone,
	"definitief_door" text,
	"geschrapt_op" timestamp with time zone,
	"geschrapt_door" text,
	CONSTRAINT "document_versie_nummer" UNIQUE("document_id","versienummer")
);
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_vervallen_door_auth_user_id_fk" FOREIGN KEY ("vervallen_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_definitief_door_auth_user_id_fk" FOREIGN KEY ("definitief_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_geschrapt_door_auth_user_id_fk" FOREIGN KEY ("geschrapt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_document_fk" FOREIGN KEY ("document_id","bedrijf_id") REFERENCES "public"."document"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_bestand_fk" FOREIGN KEY ("bestand_id","bedrijf_id") REFERENCES "public"."bestand"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_bedrijf_idx" ON "document" USING btree ("bedrijf_id","soort");--> statement-breakpoint
CREATE UNIQUE INDEX "document_versie_een_concept" ON "document_versie" USING btree ("document_id") WHERE "document_versie"."status" = 'concept';--> statement-breakpoint
CREATE INDEX "document_versie_document_idx" ON "document_versie" USING btree ("bedrijf_id","document_id");