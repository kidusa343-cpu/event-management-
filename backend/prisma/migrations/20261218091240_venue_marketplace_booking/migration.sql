CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateEnum
CREATE TYPE "VenueCategory" AS ENUM ('BALLROOM', 'ROOFTOP', 'TERRACE', 'GARDEN', 'VILLA', 'HOTEL', 'RESTAURANT', 'LOFT', 'WATERFRONT');

-- CreateEnum
CREATE TYPE "VenueSetting" AS ENUM ('INDOOR', 'OUTDOOR', 'INDOOR_OUTDOOR');

-- CreateEnum
CREATE TYPE "SpaceSetting" AS ENUM ('INDOOR', 'OUTDOOR');

-- CreateEnum
CREATE TYPE "VenueStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('WEDDING', 'CORPORATE', 'BIRTHDAY', 'GALA', 'CONFERENCE', 'PRIVATE_DINNER', 'PRODUCT_LAUNCH', 'CELEBRATION');

-- CreateEnum
CREATE TYPE "FeeKind" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "SelectionList" AS ENUM ('MAYBE', 'MY_CHOICES');

-- CreateEnum
CREATE TYPE "BookingRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PLANNING', 'ARCHIVED');

-- CreateTable
CREATE TABLE "venues" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "tagline" VARCHAR(240) NOT NULL,
    "description" TEXT NOT NULL,
    "category" "VenueCategory" NOT NULL,
    "setting" "VenueSetting" NOT NULL,
    "status" "VenueStatus" NOT NULL DEFAULT 'DRAFT',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "address" VARCHAR(240) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "region" VARCHAR(100) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "hourly_rate_minor" INTEGER NOT NULL,
    "tax_basis_points" INTEGER NOT NULL DEFAULT 0,
    "deposit_basis_points" INTEGER NOT NULL DEFAULT 3000,
    "max_capacity" INTEGER NOT NULL,
    "event_types" "EventType"[],
    "facilities" TEXT[],
    "accessibility" TEXT[],
    "parking_available" BOOLEAN NOT NULL DEFAULT false,
    "parking_spaces" INTEGER,
    "parking_details" TEXT NOT NULL DEFAULT '',
    "booking_conditions" TEXT[],
    "cancellation_policy" TEXT NOT NULL DEFAULT '',
    "slot_step_minutes" INTEGER NOT NULL DEFAULT 30,
    "min_duration_minutes" INTEGER NOT NULL DEFAULT 120,
    "max_duration_minutes" INTEGER NOT NULL DEFAULT 720,
    "lead_time_minutes" INTEGER NOT NULL DEFAULT 2880,
    "horizon_days" INTEGER NOT NULL DEFAULT 540,
    "buffer_before_minutes" INTEGER NOT NULL DEFAULT 60,
    "buffer_after_minutes" INTEGER NOT NULL DEFAULT 60,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_images" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(240) NOT NULL,
    "credit" VARCHAR(240),
    "position" INTEGER NOT NULL,

    CONSTRAINT "venue_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_spaces" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "setting" "SpaceSetting" NOT NULL,
    "area_sqm" DECIMAL(8,1) NOT NULL,
    "length_m" DECIMAL(6,1),
    "width_m" DECIMAL(6,1),
    "ceiling_height_m" DECIMAL(5,1),
    "capacity_standing" INTEGER,
    "capacity_banquet" INTEGER,
    "capacity_theatre" INTEGER,
    "capacity_classroom" INTEGER,
    "capacity_cocktail" INTEGER,
    "position" INTEGER NOT NULL,

    CONSTRAINT "venue_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_pricing_rules" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "days_of_week" INTEGER[],
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "rate_basis_points" INTEGER NOT NULL,

    CONSTRAINT "venue_pricing_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_fees" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "kind" "FeeKind" NOT NULL,
    "amount_minor" INTEGER,
    "basis_points" INTEGER,
    "position" INTEGER NOT NULL,

    CONSTRAINT "venue_fees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_opening_hours" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "open_minute" INTEGER NOT NULL,
    "close_minute" INTEGER NOT NULL,

    CONSTRAINT "venue_opening_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_blackouts" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" VARCHAR(240) NOT NULL,

    CONSTRAINT "venue_blackouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_reviews" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "author_name" VARCHAR(100) NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "event_type" "EventType",
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "venue_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "selections" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "list" "SelectionList" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "selections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_requests" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "BookingRequestStatus" NOT NULL DEFAULT 'PENDING',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "event_type" "EventType" NOT NULL,
    "notes" TEXT,
    "currency" CHAR(3) NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "deposit_minor" INTEGER NOT NULL,
    "quote" JSONB NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "responded_by_id" UUID,
    "decline_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "booking_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "booking_request_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "block_starts_at" TIMESTAMPTZ(3) NOT NULL,
    "block_ends_at" TIMESTAMPTZ(3) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "deposit_minor" INTEGER NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'PLANNING',
    "event_type" "EventType" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "venues_slug_key" ON "venues"("slug");

-- CreateIndex
CREATE INDEX "venues_status_featured_idx" ON "venues"("status", "featured");

-- CreateIndex
CREATE INDEX "venues_status_category_idx" ON "venues"("status", "category");

-- CreateIndex
CREATE INDEX "venues_status_city_idx" ON "venues"("status", "city");

-- CreateIndex
CREATE INDEX "venues_organization_id_idx" ON "venues"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "venue_images_venue_id_position_key" ON "venue_images"("venue_id", "position");

-- CreateIndex
CREATE INDEX "venue_spaces_venue_id_idx" ON "venue_spaces"("venue_id");

-- CreateIndex
CREATE INDEX "venue_pricing_rules_venue_id_idx" ON "venue_pricing_rules"("venue_id");

-- CreateIndex
CREATE INDEX "venue_fees_venue_id_idx" ON "venue_fees"("venue_id");

-- CreateIndex
CREATE INDEX "venue_opening_hours_venue_id_day_of_week_idx" ON "venue_opening_hours"("venue_id", "day_of_week");

-- CreateIndex
CREATE INDEX "venue_blackouts_venue_id_starts_at_idx" ON "venue_blackouts"("venue_id", "starts_at");

-- CreateIndex
CREATE INDEX "venue_reviews_venue_id_created_at_idx" ON "venue_reviews"("venue_id", "created_at");

-- CreateIndex
CREATE INDEX "selections_user_id_list_idx" ON "selections"("user_id", "list");

-- CreateIndex
CREATE UNIQUE INDEX "selections_user_id_venue_id_key" ON "selections"("user_id", "venue_id");

-- CreateIndex
CREATE INDEX "booking_requests_customer_id_created_at_idx" ON "booking_requests"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_requests_venue_id_status_starts_at_idx" ON "booking_requests"("venue_id", "status", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_requests_customer_id_idempotency_key_key" ON "booking_requests"("customer_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_booking_request_id_key" ON "bookings"("booking_request_id");

-- CreateIndex
CREATE INDEX "bookings_customer_id_starts_at_idx" ON "bookings"("customer_id", "starts_at");

-- CreateIndex
CREATE INDEX "bookings_venue_id_block_starts_at_idx" ON "bookings"("venue_id", "block_starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "events_booking_id_key" ON "events"("booking_id");

-- CreateIndex
CREATE INDEX "events_owner_id_starts_at_idx" ON "events"("owner_id", "starts_at");

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_images" ADD CONSTRAINT "venue_images_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_spaces" ADD CONSTRAINT "venue_spaces_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_pricing_rules" ADD CONSTRAINT "venue_pricing_rules_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_fees" ADD CONSTRAINT "venue_fees_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_opening_hours" ADD CONSTRAINT "venue_opening_hours_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_blackouts" ADD CONSTRAINT "venue_blackouts_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_reviews" ADD CONSTRAINT "venue_reviews_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "selections" ADD CONSTRAINT "selections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "selections" ADD CONSTRAINT "selections_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_responded_by_id_fkey" FOREIGN KEY ("responded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_booking_request_id_fkey" FOREIGN KEY ("booking_request_id") REFERENCES "booking_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written integrity controls (security.md §6, design.md §5.3)
-- ---------------------------------------------------------------------------

-- No two CONFIRMED bookings of the same venue may have overlapping block periods
-- (half-open [start, end) so back-to-back blocks are allowed). This is the source of truth for
-- double-booking prevention; application availability checks are advisory.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "venue_id" WITH =,
    tstzrange("block_starts_at", "block_ends_at", '[)') WITH &&
  ) WHERE ("status" = 'CONFIRMED');

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_period_chk"
  CHECK ("starts_at" < "ends_at" AND "block_starts_at" <= "starts_at" AND "block_ends_at" >= "ends_at");
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_amounts_chk" CHECK ("total_minor" >= 0 AND "deposit_minor" BETWEEN 0 AND "total_minor");
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_period_chk" CHECK ("starts_at" < "ends_at");
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_guests_chk" CHECK ("guest_count" > 0);
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_amounts_chk" CHECK ("total_minor" >= 0 AND "deposit_minor" BETWEEN 0 AND "total_minor");
ALTER TABLE "events" ADD CONSTRAINT "events_period_chk" CHECK ("starts_at" < "ends_at");
ALTER TABLE "venue_blackouts" ADD CONSTRAINT "venue_blackouts_period_chk" CHECK ("starts_at" < "ends_at");
ALTER TABLE "venue_reviews" ADD CONSTRAINT "venue_reviews_rating_chk" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "venue_opening_hours" ADD CONSTRAINT "venue_opening_hours_chk"
  CHECK ("day_of_week" BETWEEN 0 AND 6 AND "open_minute" >= 0 AND "close_minute" > "open_minute" AND "close_minute" <= 2880);
ALTER TABLE "venue_pricing_rules" ADD CONSTRAINT "venue_pricing_rules_chk"
  CHECK ("start_minute" >= 0 AND "end_minute" > "start_minute" AND "end_minute" <= 1440 AND "rate_basis_points" > 0);
ALTER TABLE "venue_fees" ADD CONSTRAINT "venue_fees_chk"
  CHECK (("kind" = 'FIXED' AND "amount_minor" >= 0 AND "basis_points" IS NULL)
      OR ("kind" = 'PERCENT' AND "basis_points" >= 0 AND "amount_minor" IS NULL));
ALTER TABLE "venues" ADD CONSTRAINT "venues_amounts_chk"
  CHECK ("hourly_rate_minor" >= 0 AND "max_capacity" > 0 AND "tax_basis_points" BETWEEN 0 AND 10000
     AND "deposit_basis_points" BETWEEN 0 AND 10000 AND "slot_step_minutes" IN (15, 30, 60)
     AND "min_duration_minutes" > 0 AND "max_duration_minutes" >= "min_duration_minutes");

-- Discovery search: case-insensitive location matching.
CREATE INDEX "venues_location_search_idx" ON "venues" (lower("city"), lower("country"));
