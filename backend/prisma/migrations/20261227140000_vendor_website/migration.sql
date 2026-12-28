-- Vendor website: business profile, listing photos, paused options and supplier-side cancellation.
-- Additive only: new columns are nullable or have defaults, nothing is dropped or rewritten.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "about" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "city" VARCHAR(100) NOT NULL DEFAULT '',
ADD COLUMN     "contact_email" VARCHAR(254),
ADD COLUMN     "contact_phone" VARCHAR(40),
ADD COLUMN     "country" VARCHAR(100) NOT NULL DEFAULT '',
ADD COLUMN     "cover_url" VARCHAR(500),
ADD COLUMN     "website" VARCHAR(300);

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "cancel_reason" VARCHAR(500),
ADD COLUMN     "cancelled_by_supplier" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "vendor_services" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "vendor_bookings" ADD COLUMN     "cancel_reason" VARCHAR(500),
ADD COLUMN     "cancelled_by_supplier" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "listing_photos" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "uploaded_by_id" UUID,
    "mime_type" VARCHAR(60) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listing_photos_organization_id_created_at_idx" ON "listing_photos"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "vendor_bookings_vendor_id_start_date_idx" ON "vendor_bookings"("vendor_id", "start_date");

-- AddForeignKey
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Integrity the application relies on (also enforced by the API).
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_about_length_chk" CHECK (char_length("about") <= 2000);
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_size_chk" CHECK ("size_bytes" BETWEEN 1 AND 5242880 AND octet_length("data") = "size_bytes");
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_mime_chk" CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp'));
-- A reason or a supplier mark only ever belongs to a cancelled booking.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_supplier_cancel_chk" CHECK ("status" = 'CANCELLED' OR (NOT "cancelled_by_supplier" AND "cancel_reason" IS NULL));
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_supplier_cancel_chk" CHECK ("status" = 'CANCELLED' OR (NOT "cancelled_by_supplier" AND "cancel_reason" IS NULL));
