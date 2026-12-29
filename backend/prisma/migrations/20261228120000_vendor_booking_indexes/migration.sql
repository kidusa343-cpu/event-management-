-- Vendor website: a business's own bookings are found without reading everyone else's.
-- Counts per bucket read the first index alone; recent bookings and value per month use the second.
CREATE INDEX "vendor_bookings_vendor_id_status_end_date_start_date_idx" ON "vendor_bookings"("vendor_id", "status", "end_date", "start_date");
CREATE INDEX "vendor_bookings_vendor_id_confirmed_at_idx" ON "vendor_bookings"("vendor_id", "confirmed_at");
