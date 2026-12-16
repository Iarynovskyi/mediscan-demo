ALTER TYPE "AuditAction" ADD VALUE 'handoff_created';
ALTER TYPE "AuditAction" ADD VALUE 'phone_connected';
ALTER TYPE "AuditAction" ADD VALUE 'phone_disconnected';
ALTER TYPE "AuditAction" ADD VALUE 'phone_photo_sent';

CREATE TABLE "handoff_tokens" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "desktop_session_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "phone_session_key" TEXT,
    "device" TEXT,
    "ip" TEXT,
    "disconnected_at" TIMESTAMPTZ(3),

    CONSTRAINT "handoff_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "handoff_tokens_token_hash_key" ON "handoff_tokens"("token_hash");
CREATE UNIQUE INDEX "handoff_tokens_phone_session_key_key" ON "handoff_tokens"("phone_session_key");
CREATE INDEX "handoff_tokens_user_id_created_at_idx" ON "handoff_tokens"("user_id", "created_at");
ALTER TABLE "handoff_tokens" ADD CONSTRAINT "handoff_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "drafts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "handoff_id" UUID,
    "object_key" TEXT NOT NULL,
    "kind" "UploadKind" NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drafts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "drafts_object_key_key" ON "drafts"("object_key");
CREATE INDEX "drafts_user_id_created_at_idx" ON "drafts"("user_id", "created_at");
CREATE INDEX "drafts_created_at_idx" ON "drafts"("created_at");
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
