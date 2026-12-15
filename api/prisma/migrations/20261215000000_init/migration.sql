CREATE SEQUENCE IF NOT EXISTS "patient_code_seq";

-- CreateEnum
CREATE TYPE "StudyStatus" AS ENUM ('received', 'analyzing', 'done', 'unreliable', 'failed', 'reviewed');

-- CreateEnum
CREATE TYPE "StudySource" AS ENUM ('seed', 'manual');

-- CreateEnum
CREATE TYPE "Risk" AS ENUM ('high', 'mid', 'low');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('doctor', 'technician', 'admin');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('login', 'login_failed', 'logout', 'session_expired', 'password_changed', 'user_created', 'user_disabled', 'user_enabled', 'password_reset', 'study_opened', 'study_taken_over', 'review_saved', 'review_confirmed', 'review_unconfirmed', 'pdf_exported', 'login_rate_limited', 'study_uploaded', 'upload_rate_limited', 'study_reanalyzed', 'study_expired', 'settings_changed', 'user_roles_changed', 'stats_exported', 'audit_exported', 'locale_changed');

-- CreateEnum
CREATE TYPE "AuditObject" AS ENUM ('study', 'user', 'settings');

-- CreateEnum
CREATE TYPE "Verdict" AS ENUM ('agree', 'disagree');

-- CreateEnum
CREATE TYPE "UploadKind" AS ENUM ('jpeg', 'png');

-- CreateEnum
CREATE TYPE "UploadDevice" AS ENUM ('desktop', 'mobile');

-- CreateTable
CREATE TABLE "stored_objects" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_objects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT 'П-' || lpad(nextval('patient_code_seq')::text, 4, '0'),
    "id_hash" TEXT NOT NULL,
    "opaque_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studies" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "patient_id" UUID NOT NULL,
    "study_instance_uid" TEXT NOT NULL,
    "study_date" TIMESTAMP(3),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "StudySource" NOT NULL DEFAULT 'manual',
    "status" "StudyStatus" NOT NULL DEFAULT 'received',
    "view_position" TEXT,
    "unreliable" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_at" TIMESTAMP(3),
    "risk" "Risk",
    "sort_rank" INTEGER NOT NULL DEFAULT 0,
    "previous_study_id" UUID,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "image_id" UUID NOT NULL,
    "image_width" INTEGER NOT NULL,
    "image_height" INTEGER NOT NULL,
    "analysis_id" UUID,

    CONSTRAINT "studies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analyses" (
    "id" UUID NOT NULL,
    "study_id" UUID NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'initial',
    "superseded_at" TIMESTAMP(3),
    "view_position" TEXT,
    "model_version" TEXT NOT NULL,
    "threshold_method" TEXT NOT NULL,
    "display_method" TEXT,
    "predictions" JSONB NOT NULL,
    "triage_score" DOUBLE PRECISION,
    "triage_threshold" DOUBLE PRECISION,
    "triage_decision" TEXT,
    "triage_target" DOUBLE PRECISION,
    "input_warnings" JSONB NOT NULL,
    "unreliable" BOOLEAN NOT NULL,
    "ood_score" DOUBLE PRECISION,
    "report_text" TEXT NOT NULL,
    "removed_sentences" JSONB NOT NULL,
    "image_width" INTEGER NOT NULL,
    "image_height" INTEGER NOT NULL,
    "processing_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "heatmaps" (
    "analysis_id" UUID NOT NULL,
    "class_id" INTEGER NOT NULL,
    "object_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "heatmaps_pkey" PRIMARY KEY ("analysis_id","class_id")
);

-- CreateTable
CREATE TABLE "report_files" (
    "id" UUID NOT NULL,
    "study_id" UUID NOT NULL,
    "variant" TEXT NOT NULL,
    "object_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "login" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "roles" "Role"[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "last_login_at" TIMESTAMP(3),
    "failed_logins" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "password_changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "key" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "deadline" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "rate_counters" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rate_counters_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "login" TEXT,
    "action" "AuditAction" NOT NULL,
    "object_type" "AuditObject",
    "object_id" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "ip" TEXT,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "study_id" UUID NOT NULL,
    "conclusion" TEXT,
    "template_lang" TEXT,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMP(3),
    "updated_by_id" UUID,
    "updated_at" TIMESTAMP(3),
    "locked_by_id" UUID,
    "locked_until" TIMESTAMP(3),
    "heatmap_class" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_verdicts" (
    "review_id" UUID NOT NULL,
    "class_id" INTEGER NOT NULL,
    "class_name" TEXT NOT NULL,
    "verdict" "Verdict" NOT NULL,
    "comment" TEXT,

    CONSTRAINT "review_verdicts_pkey" PRIMARY KEY ("review_id","class_id")
);

-- CreateTable
CREATE TABLE "uploads" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "UploadKind" NOT NULL,
    "device" "UploadDevice" NOT NULL DEFAULT 'desktop',
    "size_bytes" INTEGER NOT NULL,
    "patient_id" UUID NOT NULL,
    "study_id" UUID,
    "view_position" TEXT,
    "ip" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_id" UUID,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "stored_objects_key_key" ON "stored_objects"("key");

-- CreateIndex
CREATE UNIQUE INDEX "patients_code_key" ON "patients"("code");

-- CreateIndex
CREATE UNIQUE INDEX "patients_id_hash_key" ON "patients"("id_hash");

-- CreateIndex
CREATE UNIQUE INDEX "patients_opaque_id_key" ON "patients"("opaque_id");

-- CreateIndex
CREATE UNIQUE INDEX "studies_number_key" ON "studies"("number");

-- CreateIndex
CREATE UNIQUE INDEX "studies_study_instance_uid_key" ON "studies"("study_instance_uid");

-- CreateIndex
CREATE UNIQUE INDEX "studies_image_id_key" ON "studies"("image_id");

-- CreateIndex
CREATE UNIQUE INDEX "studies_analysis_id_key" ON "studies"("analysis_id");

-- CreateIndex
CREATE INDEX "studies_status_sort_rank_received_at_idx" ON "studies"("status", "sort_rank", "received_at");

-- CreateIndex
CREATE INDEX "studies_unreliable_sort_rank_received_at_idx" ON "studies"("unreliable", "sort_rank", "received_at");

-- CreateIndex
CREATE INDEX "studies_patient_id_study_date_idx" ON "studies"("patient_id", "study_date");

-- CreateIndex
CREATE INDEX "studies_source_received_at_idx" ON "studies"("source", "received_at");

-- CreateIndex
CREATE INDEX "studies_updated_at_idx" ON "studies"("updated_at");

-- CreateIndex
CREATE INDEX "analyses_study_id_created_at_idx" ON "analyses"("study_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "report_files_study_id_variant_key" ON "report_files"("study_id", "variant");

-- CreateIndex
CREATE UNIQUE INDEX "users_login_key" ON "users"("login");

-- CreateIndex
CREATE INDEX "sessions_deadline_idx" ON "sessions"("deadline");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "rate_counters_expires_at_idx" ON "rate_counters"("expires_at");

-- CreateIndex
CREATE INDEX "audit_log_at_idx" ON "audit_log"("at");

-- CreateIndex
CREATE INDEX "audit_log_user_id_at_idx" ON "audit_log"("user_id", "at");

-- CreateIndex
CREATE INDEX "audit_log_action_at_idx" ON "audit_log"("action", "at");

-- CreateIndex
CREATE INDEX "audit_log_object_type_object_id_idx" ON "audit_log"("object_type", "object_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_study_id_key" ON "reviews"("study_id");

-- CreateIndex
CREATE INDEX "reviews_confirmed_at_idx" ON "reviews"("confirmed_at");

-- CreateIndex
CREATE INDEX "uploads_user_id_created_at_idx" ON "uploads"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "uploads_ip_created_at_idx" ON "uploads"("ip", "created_at");

-- CreateIndex
CREATE INDEX "uploads_study_id_idx" ON "uploads"("study_id");

-- AddForeignKey
ALTER TABLE "studies" ADD CONSTRAINT "studies_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studies" ADD CONSTRAINT "studies_previous_study_id_fkey" FOREIGN KEY ("previous_study_id") REFERENCES "studies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studies" ADD CONSTRAINT "studies_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "stored_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studies" ADD CONSTRAINT "studies_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heatmaps" ADD CONSTRAINT "heatmaps_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heatmaps" ADD CONSTRAINT "heatmaps_object_id_fkey" FOREIGN KEY ("object_id") REFERENCES "stored_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_files" ADD CONSTRAINT "report_files_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_files" ADD CONSTRAINT "report_files_object_id_fkey" FOREIGN KEY ("object_id") REFERENCES "stored_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_locked_by_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_verdicts" ADD CONSTRAINT "review_verdicts_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE FUNCTION audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log: журнал дій лише для додавання (% заборонено)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
