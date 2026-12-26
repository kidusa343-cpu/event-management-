-- My Event Workspace: planning spaces, members, plan items, schedule, tasks, ideas, guests,
-- suggestions, records, files, activity and notifications. Hand-assembled from prisma migrate diff.

-- CreateEnum
CREATE TYPE "WorkspaceEventType" AS ENUM ('WEDDING', 'BIRTHDAY', 'TRIP', 'CORPORATE', 'FESTIVAL', 'FAMILY', 'PRIVATE_PARTY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "WorkspaceLocationKind" AS ENUM ('HOME', 'OFFICE', 'VENUE', 'OTHER', 'UNDECIDED');

-- CreateEnum
CREATE TYPE "WorkspaceStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "PlanCategory" AS ENUM ('VENUES', 'FOOD_CATERING', 'TRANSPORTATION', 'DECORATION_SETUP', 'PHOTOGRAPHY_MEDIA', 'RENTALS_EQUIPMENT', 'ACCOMMODATION', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES', 'OTHER_SERVICES');

-- CreateEnum
CREATE TYPE "PlanItemStatus" AS ENUM ('SAVED', 'SELECTED');

-- CreateEnum
CREATE TYPE "PlanItemSource" AS ENUM ('VENUE', 'VENDOR_OPTION', 'CUSTOM');

-- CreateEnum
CREATE TYPE "PriceStatus" AS ENUM ('LISTED', 'AWAITING', 'CUSTOM', 'BOOKED');

-- CreateEnum
CREATE TYPE "ListingState" AS ENUM ('AVAILABLE', 'CHANGED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "ScheduleKind" AS ENUM ('ACTIVITY', 'APPOINTMENT', 'SETUP', 'VENDOR_ARRIVAL', 'TRAVEL', 'DEADLINE', 'REMINDER');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE', 'NOT_NEEDED');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- CreateEnum
CREATE TYPE "IdeaKind" AS ENUM ('MARKETPLACE_PHOTO', 'UPLOAD', 'LINK', 'NOTE');

-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('UNDECIDED', 'CONSIDERING', 'SELECTED');

-- CreateEnum
CREATE TYPE "GuestInvitationStatus" AS ENUM ('NOT_INVITED', 'INVITED');

-- CreateEnum
CREATE TYPE "GuestRsvp" AS ENUM ('PENDING', 'ATTENDING', 'DECLINED', 'MAYBE');

-- CreateEnum
CREATE TYPE "InvitationChannel" AS ENUM ('ACCOUNT', 'PHONE', 'LINK');

-- CreateEnum
CREATE TYPE "SuggestionKind" AS ENUM ('PLACE', 'VENDOR', 'TRANSPORT', 'SCHEDULE', 'BUDGET', 'TASK', 'ACTIVITY', 'INSPIRATION', 'GENERAL');

-- CreateEnum
CREATE TYPE "SuggestionStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CHANGES_REQUESTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SuggestionEventKind" AS ENUM ('CREATED', 'REVISED', 'COMMENTED', 'APPROVED', 'DECLINED', 'CHANGES_REQUESTED', 'WITHDRAWN', 'APPLY_FAILED');

-- CreateEnum
CREATE TYPE "RecordKind" AS ENUM ('BOOKING_CONFIRMATION', 'VENDOR_DETAILS', 'RECEIPT', 'INVOICE', 'CONTRACT', 'DOCUMENT', 'IMPORTANT_DATE', 'PRICE_CHANGE');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('INVITATION', 'SUGGESTION', 'COMMENT', 'DECISION', 'TASK_ASSIGNED', 'DEADLINE', 'BOOKING', 'PRICE_CHANGE');

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "event_type" "WorkspaceEventType" NOT NULL,
    "custom_type_label" VARCHAR(60),
    "location_kind" "WorkspaceLocationKind" NOT NULL DEFAULT 'UNDECIDED',
    "location_note" VARCHAR(200),
    "start_date" DATE,
    "end_date" DATE,
    "guest_estimate" INTEGER,
    "budget_minor" INTEGER,
    "currency" CHAR(3) NOT NULL DEFAULT 'ETB',
    "description" TEXT,
    "cover_image" VARCHAR(300),
    "status" "WorkspaceStatus" NOT NULL DEFAULT 'ACTIVE',
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_members" (
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("workspace_id","user_id")
);

-- CreateTable
CREATE TABLE "workspace_invitations" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "channel" "InvitationChannel" NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(24),
    "invitee_id" UUID,
    "token_hash" CHAR(64) NOT NULL,
    "invited_by_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "accepted_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_items" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "category" "PlanCategory" NOT NULL,
    "status" "PlanItemStatus" NOT NULL DEFAULT 'SAVED',
    "source" "PlanItemSource" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "subtitle" VARCHAR(200),
    "provider_name" VARCHAR(160),
    "image_url" VARCHAR(300),
    "image_alt" VARCHAR(300),
    "venue_id" UUID,
    "vendor_id" UUID,
    "listing_slug" VARCHAR(160),
    "option_slug" VARCHAR(80),
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "price_status" "PriceStatus" NOT NULL,
    "price_currency" CHAR(3),
    "price_lines" JSONB NOT NULL DEFAULT '[]',
    "price_total_minor" INTEGER,
    "priced_at" TIMESTAMPTZ(3),
    "price_note" VARCHAR(300),
    "listing_state" "ListingState" NOT NULL DEFAULT 'AVAILABLE',
    "pending_price" JSONB,
    "notes" TEXT,
    "booking_id" UUID,
    "added_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "workspace_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_schedule_entries" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "kind" "ScheduleKind" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "location" VARCHAR(200),
    "notes" TEXT,
    "item_id" UUID,
    "remind_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "workspace_schedule_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_tasks" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "parent_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "notes" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "priority" "TaskPriority" NOT NULL DEFAULT 'NORMAL',
    "due_date" DATE,
    "remind_at" TIMESTAMPTZ(3),
    "assignee_id" UUID,
    "category" "PlanCategory",
    "suggested_key" VARCHAR(60),
    "completed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "workspace_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_idea_collections" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_idea_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_ideas" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "kind" "IdeaKind" NOT NULL,
    "title" VARCHAR(140),
    "note" TEXT,
    "image_url" VARCHAR(300),
    "file_id" UUID,
    "link_url" VARCHAR(2000),
    "source_href" VARCHAR(300),
    "category" "PlanCategory",
    "collection_id" UUID,
    "status" "IdeaStatus" NOT NULL DEFAULT 'UNDECIDED',
    "author_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_ideas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_guests" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "group_name" VARCHAR(60),
    "invitation_status" "GuestInvitationStatus" NOT NULL DEFAULT 'NOT_INVITED',
    "rsvp" "GuestRsvp" NOT NULL DEFAULT 'PENDING',
    "plus_ones" INTEGER NOT NULL DEFAULT 0,
    "dietary" VARCHAR(300),
    "notes" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_suggestions" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "kind" "SuggestionKind" NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "reason" TEXT,
    "proposal" JSONB,
    "subject" JSONB,
    "price" JSONB,
    "status" "SuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "author_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "applied_type" VARCHAR(30),
    "applied_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_suggestion_attachments" (
    "suggestion_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,

    CONSTRAINT "workspace_suggestion_attachments_pkey" PRIMARY KEY ("suggestion_id","file_id")
);

-- CreateTable
CREATE TABLE "workspace_suggestion_comments" (
    "id" UUID NOT NULL,
    "suggestion_id" UUID NOT NULL,
    "author_id" UUID,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_suggestion_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_suggestion_events" (
    "id" UUID NOT NULL,
    "suggestion_id" UUID NOT NULL,
    "kind" "SuggestionEventKind" NOT NULL,
    "actor_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_suggestion_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_files" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "uploaded_by_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "mime_type" VARCHAR(60) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_records" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "kind" "RecordKind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "note" TEXT,
    "date" DATE,
    "file_id" UUID,
    "item_id" UUID,
    "booking_id" UUID,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_activity" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "workspace_id" UUID,
    "kind" "NotificationKind" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(500),
    "href" VARCHAR(300),
    "dedupe_key" VARCHAR(120),
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id","kind")
);

-- CreateIndex
CREATE INDEX "workspaces_owner_id_status_idx" ON "workspaces"("owner_id", "status");

-- CreateIndex
CREATE INDEX "workspace_members_user_id_idx" ON "workspace_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_invitations_token_hash_key" ON "workspace_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "workspace_invitations_workspace_id_created_at_idx" ON "workspace_invitations"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_invitations_invitee_id_idx" ON "workspace_invitations"("invitee_id");

-- CreateIndex
CREATE INDEX "workspace_items_workspace_id_deleted_at_idx" ON "workspace_items"("workspace_id", "deleted_at");

-- CreateIndex
CREATE INDEX "workspace_items_vendor_id_idx" ON "workspace_items"("vendor_id");

-- CreateIndex
CREATE INDEX "workspace_items_venue_id_idx" ON "workspace_items"("venue_id");

-- CreateIndex
CREATE INDEX "workspace_schedule_entries_workspace_id_starts_at_idx" ON "workspace_schedule_entries"("workspace_id", "starts_at");

-- CreateIndex
CREATE INDEX "workspace_tasks_workspace_id_due_date_idx" ON "workspace_tasks"("workspace_id", "due_date");

-- CreateIndex
CREATE INDEX "workspace_tasks_assignee_id_idx" ON "workspace_tasks"("assignee_id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_idea_collections_workspace_id_name_key" ON "workspace_idea_collections"("workspace_id", "name");

-- CreateIndex
CREATE INDEX "workspace_ideas_workspace_id_created_at_idx" ON "workspace_ideas"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_guests_workspace_id_name_idx" ON "workspace_guests"("workspace_id", "name");

-- CreateIndex
CREATE INDEX "workspace_suggestions_workspace_id_status_created_at_idx" ON "workspace_suggestions"("workspace_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "workspace_suggestion_comments_suggestion_id_created_at_idx" ON "workspace_suggestion_comments"("suggestion_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_suggestion_events_suggestion_id_created_at_idx" ON "workspace_suggestion_events"("suggestion_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_files_workspace_id_created_at_idx" ON "workspace_files"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_records_workspace_id_created_at_idx" ON "workspace_records"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "workspace_activity_workspace_id_created_at_idx" ON "workspace_activity"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");

-- AddForeignKey
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_accepted_by_id_fkey" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_added_by_id_fkey" FOREIGN KEY ("added_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_schedule_entries" ADD CONSTRAINT "workspace_schedule_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_schedule_entries" ADD CONSTRAINT "workspace_schedule_entries_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "workspace_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_schedule_entries" ADD CONSTRAINT "workspace_schedule_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "workspace_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_idea_collections" ADD CONSTRAINT "workspace_idea_collections_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_ideas" ADD CONSTRAINT "workspace_ideas_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_ideas" ADD CONSTRAINT "workspace_ideas_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "workspace_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_ideas" ADD CONSTRAINT "workspace_ideas_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "workspace_idea_collections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_ideas" ADD CONSTRAINT "workspace_ideas_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_guests" ADD CONSTRAINT "workspace_guests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestions" ADD CONSTRAINT "workspace_suggestions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestions" ADD CONSTRAINT "workspace_suggestions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestions" ADD CONSTRAINT "workspace_suggestions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_attachments" ADD CONSTRAINT "workspace_suggestion_attachments_suggestion_id_fkey" FOREIGN KEY ("suggestion_id") REFERENCES "workspace_suggestions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_attachments" ADD CONSTRAINT "workspace_suggestion_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "workspace_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_comments" ADD CONSTRAINT "workspace_suggestion_comments_suggestion_id_fkey" FOREIGN KEY ("suggestion_id") REFERENCES "workspace_suggestions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_comments" ADD CONSTRAINT "workspace_suggestion_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_events" ADD CONSTRAINT "workspace_suggestion_events_suggestion_id_fkey" FOREIGN KEY ("suggestion_id") REFERENCES "workspace_suggestions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_suggestion_events" ADD CONSTRAINT "workspace_suggestion_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_files" ADD CONSTRAINT "workspace_files_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_files" ADD CONSTRAINT "workspace_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "workspace_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "workspace_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_activity" ADD CONSTRAINT "workspace_activity_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_activity" ADD CONSTRAINT "workspace_activity_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Integrity rules the Prisma schema cannot express ─────────────────────────────────────

-- Exactly one owner per workspace.
CREATE UNIQUE INDEX "workspace_members_one_owner" ON "workspace_members" ("workspace_id") WHERE "role" = 'OWNER';

ALTER TABLE "workspaces"
  ADD CONSTRAINT "workspaces_dates_order" CHECK ("end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"),
  ADD CONSTRAINT "workspaces_guest_estimate_positive" CHECK ("guest_estimate" IS NULL OR "guest_estimate" > 0),
  ADD CONSTRAINT "workspaces_budget_non_negative" CHECK ("budget_minor" IS NULL OR "budget_minor" >= 0),
  ADD CONSTRAINT "workspaces_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "workspaces_version_positive" CHECK ("version" > 0),
  ADD CONSTRAINT "workspaces_archived_consistent" CHECK (("status" = 'ARCHIVED') = ("archived_at" IS NOT NULL));

ALTER TABLE "workspace_invitations"
  ADD CONSTRAINT "workspace_invitations_not_owner" CHECK ("role" <> 'OWNER'),
  ADD CONSTRAINT "workspace_invitations_target" CHECK (
    ("channel" = 'ACCOUNT' AND "email" IS NOT NULL) OR
    ("channel" = 'PHONE' AND "phone" IS NOT NULL) OR
    ("channel" = 'LINK'));

ALTER TABLE "workspace_items"
  ADD CONSTRAINT "workspace_items_source_refs" CHECK (
    ("source" = 'VENUE' AND "category" = 'VENUES' AND "listing_slug" IS NOT NULL) OR
    ("source" = 'VENDOR_OPTION' AND "category" <> 'VENUES' AND "listing_slug" IS NOT NULL AND "option_slug" IS NOT NULL) OR
    ("source" = 'CUSTOM' AND "venue_id" IS NULL AND "vendor_id" IS NULL)),
  -- An unknown price is never stored as a number; a known one always has a currency.
  ADD CONSTRAINT "workspace_items_price_shape" CHECK (
    ("price_status" = 'AWAITING' AND "price_total_minor" IS NULL) OR
    ("price_status" <> 'AWAITING' AND "price_total_minor" IS NOT NULL AND "price_total_minor" >= 0 AND "price_currency" IS NOT NULL)),
  ADD CONSTRAINT "workspace_items_booked_has_booking" CHECK ("price_status" <> 'BOOKED' OR "booking_id" IS NOT NULL),
  ADD CONSTRAINT "workspace_items_version_positive" CHECK ("version" > 0);

ALTER TABLE "workspace_schedule_entries"
  ADD CONSTRAINT "workspace_schedule_order" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at");

ALTER TABLE "workspace_tasks"
  ADD CONSTRAINT "workspace_tasks_not_own_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id");
CREATE UNIQUE INDEX "workspace_tasks_suggested_once" ON "workspace_tasks" ("workspace_id", "suggested_key")
  WHERE "suggested_key" IS NOT NULL AND "deleted_at" IS NULL;

ALTER TABLE "workspace_ideas"
  ADD CONSTRAINT "workspace_ideas_kind_payload" CHECK (
    ("kind" = 'MARKETPLACE_PHOTO' AND "image_url" IS NOT NULL) OR
    ("kind" = 'UPLOAD' AND "file_id" IS NOT NULL) OR
    ("kind" = 'LINK' AND "link_url" LIKE 'https://%') OR
    ("kind" = 'NOTE'));

ALTER TABLE "workspace_guests"
  ADD CONSTRAINT "workspace_guests_plus_ones" CHECK ("plus_ones" BETWEEN 0 AND 20);

ALTER TABLE "workspace_files"
  ADD CONSTRAINT "workspace_files_size" CHECK ("size_bytes" > 0 AND "size_bytes" <= 5242880),
  ADD CONSTRAINT "workspace_files_mime" CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));

-- One booking-confirmation record per booking and workspace.
CREATE UNIQUE INDEX "workspace_records_booking_once" ON "workspace_records" ("workspace_id", "booking_id")
  WHERE "kind" = 'BOOKING_CONFIRMATION';

-- Decision and activity history are append-only. The one permitted update is the foreign key
-- clearing the actor when that account is deleted (ON DELETE SET NULL runs as an UPDATE).
CREATE FUNCTION workspace_history_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
     AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "workspace_suggestion_events_append_only" BEFORE UPDATE ON "workspace_suggestion_events"
  FOR EACH ROW EXECUTE FUNCTION workspace_history_append_only();
CREATE TRIGGER "workspace_activity_append_only" BEFORE UPDATE ON "workspace_activity"
  FOR EACH ROW EXECUTE FUNCTION workspace_history_append_only();
