-- PERF-04: venue discovery at 100k+ venues (hand-written; Prisma's schema DSL cannot express these).
-- Measured on the 100k-venue load dataset before this migration: every search was a parallel
-- sequential scan + sort (~144 ms, three CPU workers), saturating the pool under load.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- `location` is matched with ILIKE '%term%' on city/region/country/name: trigram GIN indexes serve it.
CREATE INDEX "venues_city_trgm_idx" ON "venues" USING gin ("city" gin_trgm_ops);
CREATE INDEX "venues_region_trgm_idx" ON "venues" USING gin ("region" gin_trgm_ops);
CREATE INDEX "venues_country_trgm_idx" ON "venues" USING gin ("country" gin_trgm_ops);
CREATE INDEX "venues_name_trgm_idx" ON "venues" USING gin ("name" gin_trgm_ops);

-- Listing order (featured first, then name, id as tiebreak) for published venues; also the keyset
-- pagination order, so unfiltered pages are read straight from the index.
CREATE INDEX "venues_listing_order_idx" ON "venues" ("featured" DESC, "name", "id") WHERE "status" = 'PUBLISHED';

-- Superseded: a btree on lower(city), lower(country) cannot serve a leading-wildcard ILIKE.
DROP INDEX IF EXISTS "venues_location_search_idx";
