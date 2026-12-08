CREATE TABLE "bedrijf_nace" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"code" text NOT NULL,
	"omschrijving" text,
	"hoofdactiviteit" boolean DEFAULT false NOT NULL,
	"toegevoegd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"toegevoegd_door" text NOT NULL,
	"beeindigd_op" timestamp with time zone,
	"beeindigd_door" text
);
--> statement-breakpoint
CREATE TABLE "logboek_categorie" (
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
	CONSTRAINT "logboek_categorie_bedrijf_id_code_pk" PRIMARY KEY("bedrijf_id","code")
);
--> statement-breakpoint
CREATE TABLE "organisatie_eenheid" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"soort" text NOT NULL,
	"naam" text NOT NULL,
	"bovenliggende_id" uuid,
	"adres_straat" text,
	"adres_postcode" text,
	"adres_gemeente" text,
	"opmerking" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	"opgeheven_op" timestamp with time zone,
	"opgeheven_door" text,
	CONSTRAINT "organisatie_eenheid_id_bedrijf" UNIQUE("id","bedrijf_id")
);
--> statement-breakpoint
CREATE TABLE "persoon" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"voornaam" text NOT NULL,
	"achternaam" text NOT NULL,
	"functie" text,
	"email" text,
	"telefoon" text,
	"gebruiker_id" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	"inactief_op" timestamp with time zone,
	"inactief_door" text,
	CONSTRAINT "persoon_id_bedrijf" UNIQUE("id","bedrijf_id")
);
--> statement-breakpoint
CREATE TABLE "roltoewijzing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"persoon_id" uuid NOT NULL,
	"rol" text NOT NULL,
	"omschrijving" text,
	"eenheid_id" uuid,
	"van" date NOT NULL,
	"tot" date,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"aangemaakt_door" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "vennootschapsvorm" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "ondernemingsnummer" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "activiteiten" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "adres_straat" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "adres_postcode" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "adres_gemeente" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "adres_land" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "telefoon" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "bedrijf" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_toegevoegd_door_auth_user_id_fk" FOREIGN KEY ("toegevoegd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bedrijf_nace" ADD CONSTRAINT "bedrijf_nace_beeindigd_door_auth_user_id_fk" FOREIGN KEY ("beeindigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboek_categorie" ADD CONSTRAINT "logboek_categorie_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboek_categorie" ADD CONSTRAINT "logboek_categorie_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logboek_categorie" ADD CONSTRAINT "logboek_categorie_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_opgeheven_door_auth_user_id_fk" FOREIGN KEY ("opgeheven_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisatie_eenheid" ADD CONSTRAINT "organisatie_eenheid_bovenliggende_fk" FOREIGN KEY ("bovenliggende_id","bedrijf_id") REFERENCES "public"."organisatie_eenheid"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_gebruiker_id_auth_user_id_fk" FOREIGN KEY ("gebruiker_id") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_inactief_door_auth_user_id_fk" FOREIGN KEY ("inactief_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_persoon_fk" FOREIGN KEY ("persoon_id","bedrijf_id") REFERENCES "public"."persoon"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roltoewijzing" ADD CONSTRAINT "roltoewijzing_eenheid_fk" FOREIGN KEY ("eenheid_id","bedrijf_id") REFERENCES "public"."organisatie_eenheid"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bedrijf_nace_een_actief" ON "bedrijf_nace" USING btree ("bedrijf_id","code") WHERE "bedrijf_nace"."beeindigd_op" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "bedrijf_nace_een_hoofd" ON "bedrijf_nace" USING btree ("bedrijf_id") WHERE "bedrijf_nace"."beeindigd_op" is null and "bedrijf_nace"."hoofdactiviteit";--> statement-breakpoint
CREATE INDEX "organisatie_eenheid_bedrijf_idx" ON "organisatie_eenheid" USING btree ("bedrijf_id","soort");--> statement-breakpoint
CREATE UNIQUE INDEX "persoon_een_account" ON "persoon" USING btree ("bedrijf_id","gebruiker_id") WHERE "persoon"."gebruiker_id" is not null and "persoon"."inactief_op" is null;--> statement-breakpoint
CREATE INDEX "persoon_bedrijf_idx" ON "persoon" USING btree ("bedrijf_id","achternaam");--> statement-breakpoint
CREATE INDEX "roltoewijzing_persoon_idx" ON "roltoewijzing" USING btree ("bedrijf_id","persoon_id");--> statement-breakpoint
CREATE INDEX "roltoewijzing_rol_idx" ON "roltoewijzing" USING btree ("bedrijf_id","rol");