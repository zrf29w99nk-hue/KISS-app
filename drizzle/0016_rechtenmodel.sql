CREATE TABLE "toegang_module" (
	"bedrijf_id" uuid NOT NULL,
	"gebruiker_id" text NOT NULL,
	"module_slug" text NOT NULL,
	"niveau" text NOT NULL,
	"gewijzigd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gewijzigd_door" text NOT NULL,
	CONSTRAINT "toegang_module_bedrijf_id_gebruiker_id_module_slug_pk" PRIMARY KEY("bedrijf_id","gebruiker_id","module_slug")
);
--> statement-breakpoint
ALTER TABLE "persoon" ADD COLUMN "rapporteert_aan_id" uuid;--> statement-breakpoint
ALTER TABLE "toegang_module" ADD CONSTRAINT "toegang_module_bedrijf_id_bedrijf_id_fk" FOREIGN KEY ("bedrijf_id") REFERENCES "public"."bedrijf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toegang_module" ADD CONSTRAINT "toegang_module_gebruiker_id_auth_user_id_fk" FOREIGN KEY ("gebruiker_id") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toegang_module" ADD CONSTRAINT "toegang_module_gewijzigd_door_auth_user_id_fk" FOREIGN KEY ("gewijzigd_door") REFERENCES "public"."auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persoon" ADD CONSTRAINT "persoon_rapporteert_aan_fk" FOREIGN KEY ("rapporteert_aan_id","bedrijf_id") REFERENCES "public"."persoon"("id","bedrijf_id") ON DELETE restrict ON UPDATE no action;