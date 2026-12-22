import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
	await db.execute(sql`
   CREATE TYPE "public"."enum_artist_feedback_kind" AS ENUM('idea', 'problem', 'testimonial');
  CREATE TABLE "artist_feedback" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"pro_id" integer,
  	"kind" "enum_artist_feedback_kind" NOT NULL,
  	"message" varchar NOT NULL,
  	"quoted_as" varchar,
  	"consent_at" timestamp(3) with time zone,
  	"withdrawn_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "pros" ADD COLUMN "feedback_invite_closed_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "artist_feedback_id" integer;
  ALTER TABLE "artist_feedback" ADD CONSTRAINT "artist_feedback_pro_id_pros_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pros"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "artist_feedback_pro_idx" ON "artist_feedback" USING btree ("pro_id");
  CREATE INDEX "artist_feedback_updated_at_idx" ON "artist_feedback" USING btree ("updated_at");
  CREATE INDEX "artist_feedback_created_at_idx" ON "artist_feedback" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_artist_feedback_fk" FOREIGN KEY ("artist_feedback_id") REFERENCES "public"."artist_feedback"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_artist_feedback_id_idx" ON "payload_locked_documents_rels" USING btree ("artist_feedback_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "artist_feedback" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "artist_feedback" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_artist_feedback_fk";
  
  DROP INDEX IF EXISTS "payload_locked_documents_rels_artist_feedback_id_idx";
  ALTER TABLE "pros" DROP COLUMN "feedback_invite_closed_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "artist_feedback_id";
  DROP TYPE "public"."enum_artist_feedback_kind";`)
}
