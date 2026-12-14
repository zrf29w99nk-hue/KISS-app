CREATE TABLE "document_soort" (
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
	CONSTRAINT "document_soort_bedrijf_id_code_pk" PRIMARY KEY("bedrijf_id","code")
);
--> statement-breakpoint
ALTER TABLE "document_versie" ADD COLUMN "versielabel" text;--> statement-breakpoint
ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_aangemaakt_door_auth_user_id_fk" FOREIGN KEY ("aangemaakt_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_soort" ADD CONSTRAINT "document_soort_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;