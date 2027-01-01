-- Guest invitations: one invitation per event, and a private link for every guest to answer it with.
-- Only adds: every guest already on a list gets a link of their own (122 random bits), nothing else changes.

-- AlterTable
ALTER TABLE "workspace_guests" ADD COLUMN     "invite_token" VARCHAR(64) NOT NULL DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text),
ADD COLUMN     "joined_by_link" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "plus_ones_allowed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "responded_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "guest_invitations" (
    "workspace_id" UUID NOT NULL,
    "design" VARCHAR(40),
    "title" VARCHAR(120),
    "intro" VARCHAR(160),
    "greeting" VARCHAR(60),
    "message" VARCHAR(1200),
    "time" VARCHAR(80),
    "place" VARCHAR(200),
    "picture_id" UUID,
    "max_plus_ones" INTEGER NOT NULL DEFAULT 1,
    "ask_dietary" BOOLEAN NOT NULL DEFAULT true,
    "open_token" VARCHAR(64),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guest_invitations_pkey" PRIMARY KEY ("workspace_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guest_invitations_picture_id_key" ON "guest_invitations"("picture_id");

-- CreateIndex
CREATE UNIQUE INDEX "guest_invitations_open_token_key" ON "guest_invitations"("open_token");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_guests_invite_token_key" ON "workspace_guests"("invite_token");

-- AddForeignKey
ALTER TABLE "guest_invitations" ADD CONSTRAINT "guest_invitations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_invitations" ADD CONSTRAINT "guest_invitations_picture_id_fkey" FOREIGN KEY ("picture_id") REFERENCES "workspace_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

