-- A search for a date asked the opening hours of one venue after another until it had a page of open ones.
-- Where thousands were closed that weekday it read all of them, which took longer than the statement limit
-- when they were not in memory yet. The open weekdays now lie on the venue itself, one bit per weekday
-- (Sunday = 1, Monday = 2, … Saturday = 64), inside both search indexes.
ALTER TABLE "venues" ADD COLUMN "open_days" SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE "venues" ADD CONSTRAINT "venues_open_days_check" CHECK ("open_days" BETWEEN 0 AND 127);

UPDATE "venues" v SET "open_days" = d.days
  FROM (SELECT venue_id, bit_or(1 << day_of_week)::smallint AS days FROM "venue_opening_hours" GROUP BY venue_id) d
 WHERE d.venue_id = v.id;

-- "venue_opening_hours" stays the only place where hours are written; this keeps "open_days" in step, once per
-- statement. The venues are locked first and counted by the next statement, which then sees what somebody
-- else saved for the same venue meanwhile.
CREATE FUNCTION venue_open_days_sync() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT venue_id) INTO ids FROM new_rows;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT venue_id) INTO ids FROM old_rows;
  ELSE
    SELECT array_agg(venue_id) INTO ids FROM (SELECT venue_id FROM new_rows UNION SELECT venue_id FROM old_rows) changed;
  END IF;
  PERFORM 1 FROM venues WHERE id = ANY (ids) ORDER BY id FOR NO KEY UPDATE;
  UPDATE venues v SET open_days = d.days
    FROM (SELECT t.id, coalesce(bit_or(1 << h.day_of_week), 0)::smallint AS days
            FROM unnest(ids) AS t(id) LEFT JOIN venue_opening_hours h ON h.venue_id = t.id GROUP BY t.id) d
   WHERE v.id = d.id AND v.open_days <> d.days;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "venue_opening_hours_insert_sync" AFTER INSERT ON "venue_opening_hours"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION venue_open_days_sync();
CREATE TRIGGER "venue_opening_hours_update_sync" AFTER UPDATE ON "venue_opening_hours"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION venue_open_days_sync();
CREATE TRIGGER "venue_opening_hours_delete_sync" AFTER DELETE ON "venue_opening_hours"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION venue_open_days_sync();

-- Both listing orders with every column the filters read, so venues that do not match are passed over inside
-- the index. Partial and with DESC/INCLUDE, so Prisma cannot describe them in schema.prisma.
DROP INDEX "venues_listing_order_idx";
CREATE INDEX "venues_listing_order_idx" ON "venues" ("featured" DESC, "name", "id")
  INCLUDE ("category", "max_capacity", "event_types", "open_days")
  WHERE "status" = 'PUBLISHED';
DROP INDEX "venues_place_order_idx";
CREATE INDEX "venues_place_order_idx" ON "venues" ("country", "region", "city", "featured" DESC, "name", "id")
  INCLUDE ("category", "max_capacity", "event_types", "open_days")
  WHERE "status" = 'PUBLISHED';
