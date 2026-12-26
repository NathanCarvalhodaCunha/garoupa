-- Quem já usava o Garoupa não é interrompido: as contas que existem entram como se tivessem visto o tutorial.
ALTER TABLE "preferences" ADD COLUMN "tutorial_seen" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "preferences" ALTER COLUMN "tutorial_seen" SET DEFAULT false;
