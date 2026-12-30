import {
  completedBy,
  recommendationFor,
  recommendedFor,
  withCompletion,
  type ChecklistFacts,
  type ChosenService,
  type LocationKind,
  type Task,
  type WorkspaceEventType,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { TASK_INCLUDE, toTask } from './mapper.js';

/**
 * The checklist of an event: the recommendations for its kind next to the customer's own tasks, in one
 * list. What is ticked off by itself is worked out from the plan whenever the list is read, never stored.
 */

type Db = PrismaClient | Prisma.TransactionClient;
export const MAX_TASKS = 1000;

/** What the events already have: My Choices with their bookings, guests, a budget and a schedule. */
export async function checklistFacts(db: Db, workspaceIds: readonly string[]): Promise<Map<string, ChecklistFacts>> {
  const ids = [...new Set(workspaceIds)];
  if (ids.length === 0) return new Map();
  const [events, chosen] = await Promise.all([
    // Counted per event through the index; Prisma's `_count` would add up everybody's guests first.
    db.$queryRaw<{ id: string; hasBudget: boolean; guests: number; planned: number }[]>`
      SELECT w.id, w.budget_minor IS NOT NULL AS "hasBudget",
             (SELECT count(*)::int FROM workspace_guests g WHERE g.workspace_id = w.id) AS guests,
             (SELECT count(*)::int FROM workspace_schedule_entries e
               WHERE e.workspace_id = w.id AND e.deleted_at IS NULL AND e.kind NOT IN ('DEADLINE', 'REMINDER')) AS planned
        FROM workspaces w WHERE w.id = ANY(${ids}::uuid[])`,
    // Whether a listing is still there is looked up, not taken from the last time My Planning was opened.
    db.$queryRaw<(ChosenService & { workspaceId: string })[]>`
      SELECT i.id, i.workspace_id AS "workspaceId", i.category::text AS category, i.title, i.subtitle,
             COALESCE(i.provider_name, i.title) AS name, COALESCE(s.tags, '{}') AS tags, i.source = 'CUSTOM' AS own,
             COALESCE(b.status = 'CONFIRMED' OR vb.status = 'CONFIRMED', false) AS booked,
             i.listing_state <> 'UNAVAILABLE' AND CASE i.source
               WHEN 'VENUE' THEN EXISTS (SELECT 1 FROM venues v WHERE v.id = i.venue_id AND v.status = 'PUBLISHED')
               WHEN 'VENDOR_OPTION' THEN COALESCE(s.status = 'PUBLISHED', false) AND EXISTS (
                 SELECT 1 FROM vendor_services o WHERE o.vendor_id = i.vendor_id AND o.slug = i.option_slug AND o.active)
               ELSE true
             END AS available
        FROM workspace_items i
        LEFT JOIN vendors s ON s.id = i.vendor_id
        LEFT JOIN bookings b ON b.id = i.booking_id
        LEFT JOIN vendor_bookings vb ON vb.id = i.vendor_booking_id
       WHERE i.workspace_id = ANY(${ids}::uuid[]) AND i.deleted_at IS NULL AND i.status = 'SELECTED'
         AND i.source <> 'FLIGHT' -- getting there is not the cars on the day
       ORDER BY i.created_at, i.id`,
  ]);
  const items = new Map<string, ChosenService[]>(ids.map((id) => [id, []]));
  for (const { workspaceId, ...item } of chosen) items.get(workspaceId)!.push(item);
  return new Map(events.map(({ id, hasBudget, guests, planned }) => [id, { items: items.get(id)!, guests, hasBudget, planned }]));
}

type OpenTask = { workspaceId: string; suggestedKey: string | null; reopenedFor: string[] };

/** Of open tasks, those that are not arranged yet. Events without open recommendations cost no query. */
export async function stillOpen<T extends OpenTask>(db: Db, open: readonly T[]): Promise<T[]> {
  const facts = await checklistFacts(db, open.filter((t) => t.suggestedKey !== null).map((t) => t.workspaceId));
  return open.filter((t) => withCompletion({ ...t, status: 'TODO' }, facts.get(t.workspaceId)).status !== 'DONE');
}

/** Puts recommendations on the list that it never had; one the customer removed is not brought back. */
async function addRecommendations(tx: Prisma.TransactionClient, event: { id: string; eventType: WorkspaceEventType; locationKind: LocationKind }): Promise<void> {
  const known = new Set(
    (await tx.workspaceTask.findMany({ where: { workspaceId: event.id, suggestedKey: { not: null } }, select: { suggestedKey: true } })).map((t) => t.suggestedKey),
  );
  const missing = recommendedFor(event.eventType, event.locationKind).filter((r) => !known.has(r.key));
  const first = Date.now() - missing.length; // a millisecond apart: the list keeps the order of importance
  await tx.workspaceTask.createMany({
    data: missing.map((r, i) => ({ workspaceId: event.id, title: r.title, category: r.category ?? null, suggestedKey: r.key, createdAt: new Date(first + i) })),
  });
}

/**
 * Starts the checklist, once: with a new event, or when an event from before this feature is next opened.
 * Written without touching the event's version or date, as looking at it is not a change.
 */
export async function startChecklist(tx: Prisma.TransactionClient, workspaceId: string, now: Date): Promise<void> {
  const claimed = await tx.$queryRaw<{ eventType: WorkspaceEventType; locationKind: LocationKind }[]>`
    UPDATE workspaces SET checklist_started_at = ${now}
    WHERE id = ${workspaceId}::uuid AND checklist_started_at IS NULL AND status = 'ACTIVE'
    RETURNING event_type AS "eventType", location_kind AS "locationKind"`;
  if (claimed[0]) await addRecommendations(tx, { id: workspaceId, ...claimed[0] });
}

/** Every item of the list as the customer sees it, started first if need be. Pass the event if it is being read anyway. */
export async function readChecklist(
  prisma: PrismaClient,
  clock: Clock,
  workspaceId: string,
  known?: Promise<{ status: string; checklistStartedAt: Date | null }>,
): Promise<Task[]> {
  const event = await (known ?? prisma.workspace.findUnique({ where: { id: workspaceId }, select: { status: true, checklistStartedAt: true } }));
  if (event?.status === 'ACTIVE' && !event.checklistStartedAt) await prisma.$transaction((tx) => startChecklist(tx, workspaceId, clock()));
  const [rows, facts] = await Promise.all([
    prisma.workspaceTask.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_TASKS,
      include: TASK_INCLUDE,
    }),
    checklistFacts(prisma, [workspaceId]),
  ]);
  return rows.map((t) => toTask(t, facts.get(workspaceId)));
}

/**
 * After a change of the kind of event or its place: new recommendations come, and those that no longer fit go
 * as long as nobody has done anything with them. A person's own (`createdById`) or changed ones always stay.
 */
export async function followEvent(tx: Prisma.TransactionClient, workspaceId: string): Promise<void> {
  const event = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { id: true, eventType: true, locationKind: true, checklistStartedAt: true } });
  if (!event.checklistStartedAt) return;
  const fitting = recommendedFor(event.eventType, event.locationKind).map((r) => r.key);
  // Locked first: a teammate's note or step at this very moment is either seen below or finds the item gone.
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM workspace_tasks
     WHERE workspace_id = ${workspaceId}::uuid AND deleted_at IS NULL AND created_by_id IS NULL AND version = 1 AND status = 'TODO'
       AND suggested_key IS NOT NULL AND suggested_key <> ALL(${fitting}::text[])
       FOR UPDATE`;
  const untouched = locked.length
    ? await tx.workspaceTask.findMany({ where: { id: { in: locked.map((t) => t.id) }, subtasks: { none: {} } }, select: { id: true, suggestedKey: true } })
    : [];
  const facts = untouched.length ? (await checklistFacts(tx, [workspaceId])).get(workspaceId)! : null;
  const leaving = untouched.filter((t) => recommendationFor(t.suggestedKey!) && !completedBy(t.suggestedKey!, facts!));
  if (leaving.length) await tx.workspaceTask.deleteMany({ where: { id: { in: leaving.map((t) => t.id) } } });
  await addRecommendations(tx, event);
}
