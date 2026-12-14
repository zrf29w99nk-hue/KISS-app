CREATE TABLE "externe_contact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"organisatie_id" uuid NOT NULL,
	"naam" text NOT NULL,
	"rol" text NOT NULL,
	"omschrijving" text,
	"telefoon" text,
	"email" text,
	"van" date NOT NULL,
	"tot" date,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "externe_organisatie" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"naam" text NOT NULL,
	"ondernemingsnummer" text,
	"adres_straat" text,
	"adres_postcode" text,
	"adres_gemeente" text,
	"telefoon" text,
	"email" text,
	"website" text,
	"klantnummer" text,
	"opmerking" text,
	"van" date NOT NULL,
	"tot" date,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	CONSTRAINT "externe_organisatie_id_bedrijf" UNIQUE("id","bedrijf_id")
);
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "huisstijl_kleur" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "logo_bestand_id" uuid;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "nood_verzamelplaats" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "nood_ehbo" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "nood_nummers" text;--> statement-breakpoint
ALTER TABLE "document_versie" ADD COLUMN "ondertekend_door_id" uuid;--> statement-breakpoint
ALTER TABLE "document_versie" ADD COLUMN "ondertekend_op" date;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD COLUMN "nood_verzamelplaats" text;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD COLUMN "nood_ehbo" text;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD COLUMN "nood_nummers" text;--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_contact" ADD CONSTRAINT "externe_contact_organisatie_fk" FOREIGN KEY ("organisatie_id","bedrijf_id") REFERENCES "public"."externe_organisatie"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "externe_organisatie" ADD CONSTRAINT "externe_organisatie_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "externe_contact_organisatie_idx" ON "externe_contact" USING btree ("bedrijf_id","organisatie_id");--> statement-breakpoint
CREATE INDEX "externe_organisatie_bedrijf_idx" ON "externe_organisatie" USING btree ("bedrijf_id","soort");--> statement-breakpoint
ALTER TABLE "document_versie" ADD CONSTRAINT "document_versie_ondertekend_fk" FOREIGN KEY ("ondertekend_door_id","bedrijf_id") REFERENCES "public"."persoon"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;