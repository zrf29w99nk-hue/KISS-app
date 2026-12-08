CREATE TABLE "activiteit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "activiteit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tijdstip" timestamp with time zone DEFAULT now() NOT NULL,
	"bedrijf_id" uuid,
	"gebruiker_id" text,
	"tabel" text NOT NULL,
	"object_id" text,
	"handeling" text NOT NULL,
	"wijzigingen" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bestand" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"opslag_sleutel" text NOT NULL,
	"naam" text NOT NULL,
	"mime_type" text NOT NULL,
	"grootte" bigint NOT NULL,
	"sha256" text NOT NULL,
	"opgeladen_op" timestamp with time zone DEFAULT now() NOT NULL,
	"opgeladen_door" text NOT NULL,
	"verwijderd_op" timestamp with time zone,
	"verwijderd_door" text,
	"fysiek_verwijderd_op" timestamp with time zone,
	CONSTRAINT "bestand_opslag_sleutel_unique" UNIQUE("opslag_sleutel"),
	CONSTRAINT "bestand_id_bedrijf" UNIQUE("id","bedrijf_id")
);
--> statement-breakpoint
CREATE TABLE "bestand_gebruik" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bedrijf_id" uuid NOT NULL,
	"bestand_id" uuid NOT NULL,
	"eigenaar_type" text NOT NULL,
	"eigenaar_id" text NOT NULL,
	"te_bewaren" boolean DEFAULT true NOT NULL,
	"sinds" timestamp with time zone DEFAULT now() NOT NULL,
	"toegevoegd_door" text NOT NULL,
	"beeindigd_op" timestamp with time zone,
	"beeindigd_door" text
);
--> statement-breakpoint
ALTER TABLE "bestand" ADD CONSTRAINT "bestand_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bestand" ADD CONSTRAINT "bestand_opgeladen_door_auth_user_id_fk" FOREIGN KEY ("opgeladen_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bestand" ADD CONSTRAINT "bestand_verwijderd_door_auth_user_id_fk" FOREIGN KEY ("verwijderd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bestand_gebruik" ADD CONSTRAINT "bestand_gebruik_toegevoegd_door_auth_user_id_fk" FOREIGN KEY ("toegevoegd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bestand_gebruik" ADD CONSTRAINT "bestand_gebruik_beeindigd_door_auth_user_id_fk" FOREIGN KEY ("beeindigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bestand_gebruik" ADD CONSTRAINT "bestand_gebruik_bestand_fk" FOREIGN KEY ("bestand_id","bedrijf_id") REFERENCES "public"."bestand"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activiteit_log_bedrijf_idx" ON "activiteit_log" USING btree ("bedrijf_id","id");--> statement-breakpoint
CREATE INDEX "bestand_bedrijf_idx" ON "bestand" USING btree ("bedrijf_id","opgeladen_op");--> statement-breakpoint
CREATE UNIQUE INDEX "bestand_gebruik_een_actief" ON "bestand_gebruik" USING btree ("bestand_id","eigenaar_type","eigenaar_id") WHERE "bestand_gebruik"."beeindigd_op" is null;--> statement-breakpoint
CREATE INDEX "bestand_gebruik_eigenaar_idx" ON "bestand_gebruik" USING btree ("bedrijf_id","eigenaar_type","eigenaar_id");