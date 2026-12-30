-- Flights booked for an event, and the plan item that shows one.
CREATE TABLE "flight_bookings" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "workspace_id" UUID,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "provider" VARCHAR(40) NOT NULL,
    "is_sample" BOOLEAN NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "offer_id" VARCHAR(600) NOT NULL,
    "depart_on" DATE NOT NULL,
    "return_on" DATE,
    "departs_at" TIMESTAMPTZ(3) NOT NULL,
    "passengers" INTEGER NOT NULL,
    "itinerary" JSONB NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "fare_minor" INTEGER NOT NULL,
    "discount_percent" INTEGER NOT NULL,
    "discount_minor" INTEGER NOT NULL,
    "taxes_minor" INTEGER NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "flight_bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "flight_bookings_passengers" CHECK ("passengers" BETWEEN 1 AND 9),
    CONSTRAINT "flight_bookings_dates" CHECK ("return_on" IS NULL OR "return_on" >= "depart_on"),
    CONSTRAINT "flight_bookings_total" CHECK (
      "fare_minor" >= 0 AND "taxes_minor" >= 0 AND "discount_minor" BETWEEN 0 AND "fare_minor"
      AND "total_minor" = "fare_minor" - "discount_minor" + "taxes_minor"),
    CONSTRAINT "flight_bookings_cancelled" CHECK (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)),
    -- A sample booking can never pass for a real one, nor the other way round.
    CONSTRAINT "flight_bookings_sample_reference" CHECK ("is_sample" = ("reference" LIKE 'TEST-%'))
);

CREATE UNIQUE INDEX "flight_bookings_customer_id_idempotency_key_key" ON "flight_bookings"("customer_id", "idempotency_key");
CREATE INDEX "flight_bookings_workspace_id_idx" ON "flight_bookings"("workspace_id");

ALTER TABLE "flight_bookings" ADD CONSTRAINT "flight_bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flight_bookings" ADD CONSTRAINT "flight_bookings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workspace_items" ADD COLUMN "flight_booking_id" UUID;
CREATE INDEX "workspace_items_flight_booking_id_idx" ON "workspace_items"("flight_booking_id");
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_flight_booking_id_fkey" FOREIGN KEY ("flight_booking_id") REFERENCES "flight_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The plan's own rules, extended to flights.
ALTER TABLE "workspace_items"
  DROP CONSTRAINT "workspace_items_source_refs",
  DROP CONSTRAINT "workspace_items_booked_has_booking",
  DROP CONSTRAINT "workspace_items_one_booking",
  ADD CONSTRAINT "workspace_items_source_refs" CHECK (
    ("source" = 'VENUE' AND "category" = 'VENUES' AND "listing_slug" IS NOT NULL) OR
    ("source" = 'VENDOR_OPTION' AND "category" <> 'VENUES' AND "listing_slug" IS NOT NULL AND "option_slug" IS NOT NULL) OR
    ("source" = 'CUSTOM' AND "venue_id" IS NULL AND "vendor_id" IS NULL) OR
    ("source" = 'FLIGHT' AND "category" = 'TRANSPORTATION' AND "venue_id" IS NULL AND "vendor_id" IS NULL)),
  ADD CONSTRAINT "workspace_items_booked_has_booking" CHECK (
    "price_status" <> 'BOOKED' OR num_nonnulls("booking_id", "vendor_booking_id", "flight_booking_id") > 0),
  ADD CONSTRAINT "workspace_items_one_booking" CHECK (num_nonnulls("booking_id", "vendor_booking_id", "flight_booking_id") <= 1);
