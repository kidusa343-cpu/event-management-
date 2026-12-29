-- Event checklist: recommendations per kind of event, ticked off by what the event already has.
-- Additive only: two event types and two columns that are nullable or have defaults; nothing is dropped.

-- AlterEnum
ALTER TYPE "WorkspaceEventType" ADD VALUE IF NOT EXISTS 'ENGAGEMENT' BEFORE 'BIRTHDAY';
ALTER TYPE "WorkspaceEventType" ADD VALUE IF NOT EXISTS 'GRADUATION' BEFORE 'TRIP';

-- AlterTable: when the recommendations were put on the event's checklist (null: not yet, done when it is next opened).
ALTER TABLE "workspaces" ADD COLUMN     "checklist_started_at" TIMESTAMPTZ(3);

-- AlterTable: what a customer has unticked an item for, so that it stays open until something new is chosen.
ALTER TABLE "workspace_tasks" ADD COLUMN     "reopened_for" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Suggested tasks people had already added get the name their recommendation has now, so that an event does
-- not end up with both. Titles, notes, dates, status and everything else about them stay as they are.
-- An event may hold several that share a recommendation now ("Book catering" and "Arrange a tasting"), but only
-- one task may carry its name (workspace_tasks_suggested_once): the oldest does, the others stay on the list as
-- tasks of the customer's own. Removed ones are not on the list and all keep saying it was not wanted.
WITH renamed(old_key, new_key) AS (VALUES
  ('book-venue', 'venue'), ('choose-place', 'venue'), ('site', 'venue'), ('place', 'venue'),
  ('catering-tasting', 'food'), ('catering', 'food'), ('drinks-food', 'food'),
  ('photographer', 'photography'), ('wedding-car', 'transport'), ('shuttles', 'transport'),
  ('decor', 'decoration'), ('decorations', 'decoration'),
  ('music', 'entertainment'), ('lineup', 'entertainment'), ('av', 'rentals'), ('stage', 'rentals')
), named AS (
  SELECT t."id", r.new_key, t."deleted_at" IS NOT NULL OR (
    row_number() OVER (PARTITION BY t."workspace_id", r.new_key, t."deleted_at" IS NULL ORDER BY t."created_at", t."id") = 1
    AND NOT EXISTS (
      SELECT 1 FROM "workspace_tasks" o
      WHERE o."workspace_id" = t."workspace_id" AND o."suggested_key" = r.new_key AND o."deleted_at" IS NULL
    )
  ) AS carries_it
  FROM "workspace_tasks" t JOIN renamed r ON r.old_key = t."suggested_key"
)
UPDATE "workspace_tasks" AS t SET "suggested_key" = CASE WHEN n.carries_it THEN n.new_key END
FROM named n WHERE n."id" = t."id";
