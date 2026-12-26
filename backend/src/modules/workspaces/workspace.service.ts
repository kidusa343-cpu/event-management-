import {
  planningProgress,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
  type Workspace,
  type WorkspaceCard,
  type WorkspaceOverview,
  type WorkspaceRole,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import type { WorkspaceAccess } from './access.js';
import { logActivity } from './journal.js';
import {
  ACTIVITY_INCLUDE,
  SUGGESTION_INCLUDE,
  TASK_INCLUDE,
  WORKSPACE_SELECT,
  toActivity,
  toDateOrNull,
  toScheduleEntry,
  toSuggestion,
  toTask,
  toWorkspace,
  type WorkspaceRow,
} from './mapper.js';
import type { PlanService } from './plan.service.js';

const PROGRESS_COUNTS = {
  _count: {
    select: {
      members: true,
      guests: true,
      items: { where: { deletedAt: null, status: 'SELECTED' } },
    },
  },
} as const;

/** Workspaces a person can own at once; keeps one account from exhausting storage. */
export const MAX_WORKSPACES_PER_OWNER = 100;

export class WorkspaceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly plan: PlanService,
    private readonly clock: Clock,
  ) {}

  async create(userId: string, input: CreateWorkspaceInput): Promise<Workspace> {
    const owned = await this.prisma.workspace.count({ where: { ownerId: userId } });
    if (owned >= MAX_WORKSPACES_PER_OWNER) throw Errors.conflict(`You can keep up to ${MAX_WORKSPACES_PER_OWNER} workspaces. Delete one you no longer need.`);
    const row = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          ownerId: userId,
          name: input.name,
          eventType: input.eventType,
          customTypeLabel: input.customTypeLabel ?? null,
          locationKind: input.locationKind,
          locationNote: input.locationNote ?? null,
          startDate: toDateOrNull(input.startDate) ?? null,
          endDate: toDateOrNull(input.endDate) ?? null,
          guestEstimate: input.guestEstimate ?? null,
          budgetMinor: input.budgetMinor ?? null,
          currency: input.currency,
          coverImage: input.coverImage ?? null,
          description: input.description ?? null,
          members: { create: { userId, role: 'OWNER' } },
        },
        select: WORKSPACE_SELECT,
      });
      await logActivity(tx, ws.id, userId, 'workspace.created', `Started planning ${ws.name}`);
      return ws;
    });
    return toWorkspace(row, 'OWNER');
  }

  async list(userId: string, status: 'ACTIVE' | 'ARCHIVED'): Promise<WorkspaceCard[]> {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId, workspace: { status } },
      select: {
        role: true,
        workspace: {
          select: {
            ...WORKSPACE_SELECT,
            ...PROGRESS_COUNTS,
            items: {
              where: { deletedAt: null, status: 'SELECTED' },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              take: 4,
              select: { title: true, category: true, imageUrl: true, imageAlt: true },
            },
          },
        },
      },
      orderBy: { workspace: { updatedAt: 'desc' } },
      take: 200,
    });
    const ids = memberships.map((m) => m.workspace.id);
    const [facts, mine] = await Promise.all([
      this.progressFacts(ids),
      this.prisma.workspaceActivity.groupBy({ by: ['workspaceId'], where: { workspaceId: { in: ids }, actorId: userId }, _max: { createdAt: true } }),
    ]);
    const lastPlanned = new Map(mine.map((a) => [a.workspaceId, a._max.createdAt]));
    return memberships.map(({ role, workspace: w }) => {
      const f = facts.get(w.id)!;
      const cover = w.items.find((i) => i.imageUrl);
      return {
        ...toWorkspace(w, role, cover?.imageUrl ? { url: cover.imageUrl, alt: cover.imageAlt ?? cover.title } : null),
        progress: planningProgress(progressInput(w, f, w._count.guests)),
        preview: w.items.map((i) => ({ title: i.title, category: i.category, image: i.imageUrl ? { url: i.imageUrl, alt: i.imageAlt ?? i.title, credit: null } : null })),
        selectedCount: w._count.items,
        lastPlannedAt: lastPlanned.get(w.id)?.toISOString() ?? null,
        memberCount: w._count.members,
      };
    });
  }

  /** Selected-place, selected-service and task counts per workspace, in three grouped queries. */
  private async progressFacts(ids: string[]) {
    const facts = new Map(ids.map((id) => [id, { selectedVenues: 0, selectedServices: 0, tasksOpen: 0, tasksDone: 0 }]));
    if (ids.length === 0) return facts;
    const [items, tasks] = await Promise.all([
      this.prisma.planItem.groupBy({
        by: ['workspaceId', 'category'],
        where: { workspaceId: { in: ids }, deletedAt: null, status: 'SELECTED' },
        _count: { _all: true },
      }),
      this.prisma.workspaceTask.groupBy({
        by: ['workspaceId', 'status'],
        where: { workspaceId: { in: ids }, deletedAt: null, parentId: null },
        _count: { _all: true },
      }),
    ]);
    for (const r of items) {
      const f = facts.get(r.workspaceId)!;
      if (r.category === 'VENUES') f.selectedVenues += r._count._all;
      else f.selectedServices += r._count._all;
    }
    for (const r of tasks) {
      const f = facts.get(r.workspaceId)!;
      if (r.status === 'DONE') f.tasksDone += r._count._all;
      else if (r.status !== 'NOT_NEEDED') f.tasksOpen += r._count._all;
    }
    return facts;
  }

  async row(workspaceId: string): Promise<WorkspaceRow> {
    const row = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: WORKSPACE_SELECT });
    if (!row) throw Errors.notFound('Workspace');
    return row;
  }

  async get(access: WorkspaceAccess): Promise<Workspace> {
    const row = await this.row(access.workspaceId);
    return toWorkspace(row, access.role, await this.fallbackCover(access.workspaceId));
  }

  private async fallbackCover(workspaceId: string) {
    const item = await this.prisma.planItem.findFirst({
      where: { workspaceId, deletedAt: null, status: 'SELECTED', imageUrl: { not: null } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { imageUrl: true, imageAlt: true, title: true },
    });
    return item?.imageUrl ? { url: item.imageUrl, alt: item.imageAlt ?? item.title } : null;
  }

  async update(access: WorkspaceAccess, input: UpdateWorkspaceInput): Promise<Workspace> {
    const { version, startDate, endDate, ...rest } = input;
    const current = await this.row(access.workspaceId);
    const nextStart = startDate === undefined ? current.startDate : toDateOrNull(startDate);
    const nextEnd = endDate === undefined ? current.endDate : toDateOrNull(endDate);
    if (nextStart && nextEnd && nextEnd < nextStart) throw Errors.validation([{ path: 'endDate', message: 'The end date must be on or after the start date' }]);
    const data: Prisma.WorkspaceUpdateManyMutationInput = { version: { increment: 1 } };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) (data as Record<string, unknown>)[k] = v;
    if (startDate !== undefined) data.startDate = toDateOrNull(startDate) ?? null;
    if (endDate !== undefined) data.endDate = toDateOrNull(endDate) ?? null;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspace.updateMany({ where: { id: access.workspaceId, version, status: 'ACTIVE' }, data });
      if (count === 0) throw Errors.versionConflict('This workspace');
      await logActivity(tx, access.workspaceId, access.userId, 'workspace.updated', `Updated the event details`);
    });
    return this.get(access);
  }

  async setArchived(access: WorkspaceAccess, archived: boolean, version: number): Promise<Workspace> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspace.updateMany({
        where: { id: access.workspaceId, version, status: archived ? 'ACTIVE' : 'ARCHIVED' },
        data: { status: archived ? 'ARCHIVED' : 'ACTIVE', archivedAt: archived ? this.clock() : null, version: { increment: 1 } },
      });
      if (count === 0) throw Errors.versionConflict('This workspace');
      await logActivity(tx, access.workspaceId, access.userId, archived ? 'workspace.archived' : 'workspace.restored', archived ? 'Archived the workspace' : 'Restored the workspace');
    });
    return this.get({ ...access, archived });
  }

  async remove(access: WorkspaceAccess, version: number): Promise<void> {
    const { count } = await this.prisma.workspace.deleteMany({ where: { id: access.workspaceId, version } });
    if (count === 0) throw Errors.versionConflict('This workspace');
  }

  /**
   * A fresh copy to plan a similar event: details, plan items (prices as saved; bookings stay with the
   * original), schedule, tasks (reset to "to do", unassigned), ideas without uploads, and guests
   * (replies reset). People, suggestions, records and files are not copied.
   */
  async duplicate(access: WorkspaceAccess): Promise<Workspace> {
    const src = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: access.workspaceId },
      include: {
        items: { where: { deletedAt: null } },
        schedule: { where: { deletedAt: null } },
        tasks: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        collections: true,
        ideas: { where: { kind: { not: 'UPLOAD' } } },
        guests: true,
      },
    });
    const owned = await this.prisma.workspace.count({ where: { ownerId: access.userId } });
    if (owned >= MAX_WORKSPACES_PER_OWNER) throw Errors.conflict(`You can keep up to ${MAX_WORKSPACES_PER_OWNER} workspaces.`);
    const copyId = await this.prisma.$transaction(
      async (tx) => {
        const copy = await tx.workspace.create({
          data: {
            ownerId: access.userId,
            name: `Copy of ${src.name}`.slice(0, 120),
            eventType: src.eventType,
            customTypeLabel: src.customTypeLabel,
            locationKind: src.locationKind,
            locationNote: src.locationNote,
            startDate: src.startDate,
            endDate: src.endDate,
            guestEstimate: src.guestEstimate,
            budgetMinor: src.budgetMinor,
            currency: src.currency,
            coverImage: src.coverImage,
            description: src.description,
            members: { create: { userId: access.userId, role: 'OWNER' } },
          },
          select: { id: true },
        });
        const itemIds = new Map<string, string>();
        for (const i of src.items) {
          const booked = i.priceStatus === 'BOOKED';
          const created = await tx.planItem.create({
            data: {
              workspaceId: copy.id,
              category: i.category,
              status: i.status,
              source: i.source,
              title: i.title,
              subtitle: i.subtitle,
              providerName: i.providerName,
              imageUrl: i.imageUrl,
              imageAlt: i.imageAlt,
              venueId: i.venueId,
              vendorId: i.vendorId,
              listingSlug: i.listingSlug,
              optionSlug: i.optionSlug,
              configuration: i.configuration as Prisma.InputJsonValue,
              priceStatus: booked ? 'AWAITING' : i.priceStatus,
              priceCurrency: booked ? null : i.priceCurrency,
              priceLines: booked ? [] : (i.priceLines as Prisma.InputJsonValue),
              priceTotalMinor: booked ? null : i.priceTotalMinor,
              pricedAt: booked ? null : i.pricedAt,
              priceNote: booked ? 'The booking belongs to the original plan.' : i.priceNote,
              listingState: i.listingState,
              pendingPrice: i.pendingPrice === null ? Prisma.DbNull : (i.pendingPrice as Prisma.InputJsonValue),
              notes: i.notes,
              addedById: access.userId,
            },
            select: { id: true },
          });
          itemIds.set(i.id, created.id);
        }
        if (src.schedule.length) {
          await tx.scheduleEntry.createMany({
            data: src.schedule.map((e) => ({
              workspaceId: copy.id,
              title: e.title,
              kind: e.kind,
              startsAt: e.startsAt,
              endsAt: e.endsAt,
              allDay: e.allDay,
              location: e.location,
              notes: e.notes,
              itemId: e.itemId ? (itemIds.get(e.itemId) ?? null) : null,
              remindAt: e.remindAt,
              createdById: access.userId,
            })),
          });
        }
        const taskIds = new Map<string, string>();
        for (const t of [...src.tasks].sort((a, b) => Number(a.parentId !== null) - Number(b.parentId !== null))) {
          const created = await tx.workspaceTask.create({
            data: {
              workspaceId: copy.id,
              parentId: t.parentId ? (taskIds.get(t.parentId) ?? null) : null,
              title: t.title,
              notes: t.notes,
              priority: t.priority,
              dueDate: t.dueDate,
              remindAt: t.remindAt,
              category: t.category,
              suggestedKey: t.suggestedKey,
              createdById: access.userId,
            },
            select: { id: true },
          });
          taskIds.set(t.id, created.id);
        }
        const collectionIds = new Map<string, string>();
        for (const c of src.collections) {
          collectionIds.set(c.id, (await tx.ideaCollection.create({ data: { workspaceId: copy.id, name: c.name }, select: { id: true } })).id);
        }
        if (src.ideas.length) {
          await tx.idea.createMany({
            data: src.ideas.map((i) => ({
              workspaceId: copy.id,
              kind: i.kind,
              title: i.title,
              note: i.note,
              imageUrl: i.imageUrl,
              linkUrl: i.linkUrl,
              sourceHref: i.sourceHref,
              category: i.category,
              collectionId: i.collectionId ? (collectionIds.get(i.collectionId) ?? null) : null,
              status: i.status,
              authorId: access.userId,
            })),
          });
        }
        if (src.guests.length) {
          await tx.guest.createMany({
            data: src.guests.map((g) => ({ workspaceId: copy.id, name: g.name, email: g.email, phone: g.phone, group: g.group, plusOnes: g.plusOnes, dietary: g.dietary, notes: g.notes })),
          });
        }
        await logActivity(tx, copy.id, access.userId, 'workspace.duplicated', `Started from a copy of ${src.name}`);
        return copy.id;
      },
      { timeout: 30_000 },
    );
    return this.get({ workspaceId: copyId, ownerId: access.userId, userId: access.userId, role: 'OWNER', archived: false });
  }

  // ── Dashboard ────────────────────────────────────────────────────────────────────────────

  async overview(access: WorkspaceAccess): Promise<WorkspaceOverview> {
    const now = this.clock();
    const plan = await this.plan.plan(access.workspaceId);
    const id = access.workspaceId;
    const [row, guests, facts, upcoming, dueTasks, pending, activity] = await Promise.all([
      this.row(id),
      this.prisma.guest.count({ where: { workspaceId: id } }),
      this.progressFacts([id]),
      this.prisma.scheduleEntry.findMany({
        where: { workspaceId: id, deletedAt: null, OR: [{ startsAt: { gte: now } }, { endsAt: { gte: now } }] },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        take: 5,
      }),
      this.prisma.workspaceTask.findMany({
        where: {
          workspaceId: id,
          deletedAt: null,
          status: { in: ['TODO', 'IN_PROGRESS'] },
          ...(access.role === 'EDITOR' ? { assigneeId: access.userId } : {}),
        },
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { createdAt: 'asc' }],
        take: 5,
        include: TASK_INCLUDE,
      }),
      this.prisma.suggestion.findMany({
        where: { workspaceId: id, status: { in: ['PENDING', 'CHANGES_REQUESTED'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 5,
        include: SUGGESTION_INCLUDE,
      }),
      this.prisma.workspaceActivity.findMany({ where: { workspaceId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 6, include: ACTIVITY_INCLUDE }),
    ]);
    const selected = plan.items.filter((i) => i.status === 'SELECTED');
    const cover = selected.find((i) => i.image)?.image ?? null;
    const workspace = toWorkspace(row, access.role, cover);
    const f = facts.get(id)!;
    const progress = planningProgress(progressInput(row, f, guests));
    const priceAlerts = plan.items.filter((i) => i.listingState !== 'AVAILABLE').length;
    return {
      workspace,
      progress,
      budget: plan.budget,
      selected,
      upcoming: upcoming.map(toScheduleEntry),
      dueTasks: dueTasks.map(toTask),
      pendingSuggestions: pending.map(toSuggestion),
      nextSteps: nextSteps(access.role, row, progress.steps, priceAlerts, pending.length),
      priceAlerts,
      recentActivity: activity.map(toActivity),
    };
  }
}

function progressInput(
  w: Pick<WorkspaceRow, 'startDate' | 'locationKind' | 'budgetMinor'>,
  f: { selectedVenues: number; selectedServices: number; tasksOpen: number; tasksDone: number },
  guests: number,
) {
  return {
    hasDate: w.startDate !== null,
    placeSettled: f.selectedVenues > 0 || ['HOME', 'OFFICE', 'OTHER'].includes(w.locationKind),
    selectedServices: f.selectedServices,
    hasBudget: w.budgetMinor !== null,
    guests,
    tasksOpen: f.tasksOpen,
    tasksDone: f.tasksDone,
  };
}

/** At most four gentle, contextual next steps; the owner's differ from a helper's. */
function nextSteps(
  role: WorkspaceRole,
  w: WorkspaceRow,
  steps: { key: string; done: boolean }[],
  priceAlerts: number,
  pendingSuggestions: number,
): { key: string; title: string; href: string }[] {
  const base = `/my-events/${w.id}`;
  const done = (k: string) => steps.find((s) => s.key === k)?.done ?? false;
  const out: { key: string; title: string; href: string }[] = [];
  if (role === 'OWNER') {
    if (priceAlerts) out.push({ key: 'prices', title: `Review ${priceAlerts} listing change${priceAlerts === 1 ? '' : 's'}`, href: `${base}/budget` });
    if (pendingSuggestions) out.push({ key: 'suggestions', title: `Review ${pendingSuggestions} suggestion${pendingSuggestions === 1 ? '' : 's'}`, href: `${base}/people` });
    if (!done('date')) out.push({ key: 'date', title: 'Pick a date', href: `${base}/overview?edit=details` });
    if (!done('place')) out.push({ key: 'place', title: 'Find a place', href: `${base}/explore/venues` });
    if (!done('services')) out.push({ key: 'services', title: 'Explore services for your event', href: `${base}/explore` });
    if (!done('budget')) out.push({ key: 'budget', title: 'Set a budget', href: `${base}/budget` });
    if (!done('guests')) out.push({ key: 'guests', title: 'Start the guest list', href: `${base}/guests` });
  } else if (role !== 'VIEWER') {
    out.push({ key: 'suggest', title: 'Suggest a place or service', href: `${base}/explore` });
    out.push({ key: 'ideas', title: 'Add ideas and inspiration', href: `${base}/ideas` });
    out.push({ key: 'tasks', title: 'See your tasks', href: `${base}/tasks` });
  }
  return out.slice(0, 4);
}

