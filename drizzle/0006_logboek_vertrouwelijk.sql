ALTER TABLE "logboekitem" ADD COLUMN "vertrouwelijk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Stap 3: categorie "Idee of voorstel" heet voortaan "Suggestie" (beslist door Rob, 8/12/2026).
UPDATE "logboekitem" SET "categorie" = 'suggestie' WHERE "categorie" = 'idee';
