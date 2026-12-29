-- Puts back the text index on venue names. 20261221072049_vendor_marketplace dropped it together with the
-- city, region and country ones: it was generated, and Prisma removes indexes schema.prisma does not mention.
-- It is declared there now (as are the vendor ones). Places are searched through venues_place_order_idx.
CREATE INDEX "venues_name_trgm_idx" ON "venues" USING gin ("name" gin_trgm_ops);
