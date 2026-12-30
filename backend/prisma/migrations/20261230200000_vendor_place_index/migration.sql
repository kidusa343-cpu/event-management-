-- Marketplace destinations: vendors of one country (and city) in every category, and the list of places that
-- have published vendors. Partial, so Prisma cannot describe it in schema.prisma (like the venue indexes).
CREATE INDEX "vendors_place_idx" ON "vendors" ("country", "city") WHERE "status" = 'PUBLISHED';
