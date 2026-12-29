-- Location search: each place's venues in listing order (featured, name, id), with the columns the usual
-- filters read. The search reads the distinct places off the first three columns and then only the first
-- venues of every matching place, instead of collecting and sorting all venues of a popular city.
-- Partial and with DESC/INCLUDE, so Prisma cannot describe it in schema.prisma (like venues_listing_order_idx).
CREATE INDEX "venues_place_order_idx" ON "venues" ("country", "region", "city", "featured" DESC, "name", "id")
  INCLUDE ("category", "max_capacity", "event_types")
  WHERE "status" = 'PUBLISHED';
