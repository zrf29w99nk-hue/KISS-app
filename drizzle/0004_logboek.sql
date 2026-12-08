CREATE TABLE "logboekitem" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"jaar" integer NOT NULL,
	"volgnummer" integer NOT NULL,
	"titel" text NOT NULL,
	"tekst" text,
	"categorie" text,
	"bronkanaal" text DEFAULT 'web' NOT NULL,
	"status" text DEFAULT 'nieuw' NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	"laatste_activiteit_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "logboekitem_id_bedrijf" UNIQUE("id","bedrijf_id"),
	CONSTRAINT "logboekitem_nummer" UNIQUE("bedrijf_id","jaar","volgnummer")
);
--> statement-breakpoint
CREATE TABLE "nummer_teller" (
	"bedrijf_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"jaar" integer NOT NULL,
	"laatste" integer NOT NULL,
	CONSTRAINT "nummer_teller_bedrijf_id_soort_jaar_pk" PRIMARY KEY("bedrijf_id","soort","jaar")
);
--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboekitem" ADD CONSTRAINT "logboekitem_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nummer_teller" ADD CONSTRAINT "nummer_teller_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "logboekitem_bedrijf_idx" ON "logboekitem" USING btree ("bedrijf_id","aangemaakt_op");--> statement-breakpoint
CREATE INDEX "logboekitem_auteur_idx" ON "logboekitem" USING btree ("bedrijf_id","aangemaakt_door");