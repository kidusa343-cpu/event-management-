-- A booked plan item is backed by exactly one confirmed booking: a venue booking or a vendor booking.
-- Constraint-only change: no column, index or row is dropped or rewritten.
ALTER TABLE "workspace_items" DROP CONSTRAINT "workspace_items_booked_has_booking";
ALTER TABLE "workspace_items"
  ADD CONSTRAINT "workspace_items_booked_has_booking"
  CHECK ("price_status" <> 'BOOKED' OR "booking_id" IS NOT NULL OR "vendor_booking_id" IS NOT NULL);
ALTER TABLE "workspace_items"
  ADD CONSTRAINT "workspace_items_one_booking" CHECK ("booking_id" IS NULL OR "vendor_booking_id" IS NULL);
