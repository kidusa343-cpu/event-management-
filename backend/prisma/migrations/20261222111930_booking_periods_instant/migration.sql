-- Simple booking periods and immediate bookings. Purely additive: no existing table,
-- column, index or row is dropped or rewritten.

-- CreateEnum
CREATE TYPE "BookingPeriod" AS ENUM ('MORNING', 'LUNCH', 'AFTERNOON', 'DINNER', 'EVENING', 'FULL_DAY', 'FULL_PACKAGE');

-- AlterTable
ALTER TABLE "booking_requests" ADD COLUMN     "period" "BookingPeriod";

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "period" "BookingPeriod";

-- AlterTable
ALTER TABLE "vendor_services" ADD COLUMN     "periods" "BookingPeriod"[] DEFAULT ARRAY[]::"BookingPeriod"[];

-- AlterTable
ALTER TABLE "venues" ADD COLUMN     "period_windows" JSONB;

-- AlterTable
ALTER TABLE "workspace_items" ADD COLUMN     "details" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "location" VARCHAR(200),
ADD COLUMN     "vendor_booking_id" UUID;

-- CreateTable
CREATE TABLE "vendor_bookings" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "workspace_id" UUID,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "period" "BookingPeriod",
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "package_name" VARCHAR(160) NOT NULL,
    "configuration" JSONB NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "price_lines" JSONB NOT NULL,
    "notes" TEXT,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "vendor_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_booking_slots" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slot" VARCHAR(20) NOT NULL,

    CONSTRAINT "vendor_booking_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_bookings_customer_id_start_date_idx" ON "vendor_bookings"("customer_id", "start_date");

-- CreateIndex
CREATE INDEX "vendor_bookings_service_id_start_date_idx" ON "vendor_bookings"("service_id", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_bookings_customer_id_idempotency_key_key" ON "vendor_bookings"("customer_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "vendor_booking_slots_booking_id_idx" ON "vendor_booking_slots"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_booking_slots_service_id_date_slot_key" ON "vendor_booking_slots"("service_id", "date", "slot");

-- CreateIndex
CREATE INDEX "workspace_items_vendor_booking_id_idx" ON "workspace_items"("vendor_booking_id");

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_booking_slots" ADD CONSTRAINT "vendor_booking_slots_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "vendor_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_booking_slots" ADD CONSTRAINT "vendor_booking_slots_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_items" ADD CONSTRAINT "workspace_items_vendor_booking_id_fkey" FOREIGN KEY ("vendor_booking_id") REFERENCES "vendor_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written integrity controls
-- ---------------------------------------------------------------------------
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_dates_chk" CHECK ("end_date" >= "start_date" AND "end_date" - "start_date" < 31);
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_amount_chk" CHECK ("total_minor" >= 0);
ALTER TABLE "vendor_booking_slots" ADD CONSTRAINT "vendor_booking_slots_slot_chk"
  CHECK ("slot" IN ('DAY', 'MORNING', 'LUNCH', 'AFTERNOON', 'DINNER', 'EVENING'));
