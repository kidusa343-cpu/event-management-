import { Router, type RequestHandler } from 'express';
import {
  addContactsSchema,
  acceptInvitationSchema,
  addPlanItemSchema,
  addSuggestedTasksSchema,
  createCollectionSchema,
  createCommentSchema,
  createGuestSchema,
  createIdeaSchema,
  createInvitationSchema,
  createRecordSchema,
  createScheduleEntrySchema,
  createSuggestionSchema,
  createTaskSchema,
  createWorkspaceSchema,
  decideSuggestionSchema,
  importGuestsSchema,
  openLinkSchema,
  notificationListQuerySchema,
  replacePlanItemSchema,
  reviseSuggestionSchema,
  saveGuestInvitationSchema,
  suggestionListQuerySchema,
  updateGuestSchema,
  updateIdeaSchema,
  updateMemberSchema,
  updateNotificationPreferencesSchema,
  updatePlanItemSchema,
  updateScheduleEntrySchema,
  updateTaskSchema,
  updateWorkspaceSchema,
  uuidSchema,
  versionBodySchema,
  workspaceChildParamsSchema,
  workspaceListQuerySchema,
  type WorkspaceAction,
} from '@event-platform/shared';
import { z } from 'zod';
import { parseInput, sendData } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/authorize.js';
import { can, requireWorkspace } from './access.js';
import type { GuestInvitationService } from './guest-invitation.service.js';
import type { NotificationService } from './notification.service.js';
import type { OrganizeService } from './organize.service.js';
import type { PeopleService } from './people.service.js';
import type { PlanService } from './plan.service.js';
import type { SuggestionService } from './suggestion.service.js';
import type { WorkspaceService } from './workspace.service.js';

export interface WorkspaceServices {
  workspaces: WorkspaceService;
  plan: PlanService;
  organize: OrganizeService;
  guestInvitation: GuestInvitationService;
  people: PeopleService;
  suggestions: SuggestionService;
  notifications: NotificationService;
}

type Params = { params: Record<string, unknown> };
const childId = (req: Params) => parseInput(workspaceChildParamsSchema, { workspaceId: req.params['workspaceId'], id: req.params['id'] }).id;
const userIdParam = (req: Params) => parseInput(z.object({ userId: uuidSchema }), { userId: req.params['userId'] }).userId;

/**
 * `/workspaces/**`. Every route below `/:workspaceId` passes requireWorkspace first: membership,
 * role permission and (for changes) archived state are checked on the server for each request.
 * Routes whose permission depends on the target (an item's status, a task's assignee, an idea's
 * author) pass the base check here and the service enforces the rest.
 */
export function workspaceRouter(prisma: PrismaClient, s: WorkspaceServices): Router {
  const router = Router();
  router.use(requireAuth);
  const ws = (action: WorkspaceAction, options?: { write?: boolean }): RequestHandler => requireWorkspace(prisma, action, options);
  /** Any member may attempt; the service decides by role and target. Archived workspaces refuse. */
  const member = ws('workspace:view', { write: true });

  // ── Workspaces ───────────────────────────────────────────────────────────────────────────
  router.get('/', async (req, res) => {
    const { status } = parseInput(workspaceListQuerySchema, req.query);
    sendData(res, 200, await s.workspaces.list(req.auth!.user.id, status));
  });
  router.post('/', async (req, res) => {
    const input = parseInput(createWorkspaceSchema, req.body);
    sendData(res, 201, await s.workspaces.create(req.auth!.user.id, input));
  });
  router.get('/:workspaceId', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.workspaces.get(req.workspace!)));
  router.get('/:workspaceId/overview', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.workspaces.overview(req.workspace!)));
  router.patch('/:workspaceId', ws('workspace:manage'), async (req, res) => {
    sendData(res, 200, await s.workspaces.update(req.workspace!, parseInput(updateWorkspaceSchema, req.body)));
  });
  router.delete('/:workspaceId', ws('workspace:manage', { write: false }), async (req, res) => {
    await s.workspaces.remove(req.workspace!, parseInput(versionBodySchema, req.body).version);
    res.status(204).end();
  });
  router.post('/:workspaceId/archive', ws('workspace:manage'), async (req, res) => {
    sendData(res, 200, await s.workspaces.setArchived(req.workspace!, true, parseInput(versionBodySchema, req.body).version));
  });
  router.post('/:workspaceId/restore', ws('workspace:manage', { write: false }), async (req, res) => {
    sendData(res, 200, await s.workspaces.setArchived(req.workspace!, false, parseInput(versionBodySchema, req.body).version));
  });
  router.post('/:workspaceId/duplicate', ws('workspace:manage', { write: false }), async (req, res) => {
    sendData(res, 201, await s.workspaces.duplicate(req.workspace!));
  });

  // ── Plan items & budget ──────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/items', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.plan.plan(req.workspace!.workspaceId)));
  router.get('/:workspaceId/budget', ws('workspace:view'), async (req, res) => sendData(res, 200, (await s.plan.plan(req.workspace!.workspaceId)).budget));
  router.post('/:workspaceId/items', member, async (req, res) => sendData(res, 201, await s.plan.add(req.workspace!, parseInput(addPlanItemSchema, req.body))));
  router.post('/:workspaceId/items/import-selections', ws('plan:save'), async (req, res) => sendData(res, 200, await s.plan.importSelections(req.workspace!)));
  router.patch('/:workspaceId/items/:id', member, async (req, res) => {
    sendData(res, 200, await s.plan.update(req.workspace!, childId(req), parseInput(updatePlanItemSchema, req.body)));
  });
  router.delete('/:workspaceId/items/:id', member, async (req, res) => {
    await s.plan.remove(req.workspace!, childId(req), parseInput(versionBodySchema, req.body).version);
    res.status(204).end();
  });
  router.post('/:workspaceId/items/:id/restore', member, async (req, res) => sendData(res, 200, await s.plan.restore(req.workspace!, childId(req))));
  router.post('/:workspaceId/items/:id/replace', ws('plan:decide'), async (req, res) => {
    const { replacementId, version } = parseInput(replacePlanItemSchema, req.body);
    sendData(res, 200, await s.plan.replace(req.workspace!, childId(req), replacementId, version));
  });
  router.post('/:workspaceId/items/:id/accept-price', ws('prices:accept'), async (req, res) => {
    sendData(res, 200, await s.plan.acceptPrice(req.workspace!, childId(req), parseInput(versionBodySchema, req.body).version));
  });
  /** The owner's own confirmed bookings, to link to a venue in the plan (never creates one). */
  router.get('/:workspaceId/bookings', ws('workspace:view'), async (req, res) => {
    const access = req.workspace!;
    if (access.role !== 'OWNER') return sendData(res, 200, []);
    const rows = await prisma.booking.findMany({
      where: { customerId: access.ownerId, status: 'CONFIRMED' },
      orderBy: { startsAt: 'asc' },
      take: 100,
      select: { id: true, venueId: true, startsAt: true, endsAt: true, totalMinor: true, currency: true, venue: { select: { name: true } } },
    });
    sendData(
      res,
      200,
      rows.map((b) => ({ id: b.id, venueId: b.venueId, venueName: b.venue.name, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), totalMinor: b.totalMinor, currency: b.currency })),
    );
  });

  // ── Schedule ─────────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/schedule', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.schedule(req.workspace!.workspaceId)));
  router.post('/:workspaceId/schedule', ws('schedule:edit'), async (req, res) => {
    sendData(res, 201, await s.organize.addScheduleEntry(prisma, req.workspace!, parseInput(createScheduleEntrySchema, req.body)));
  });
  router.patch('/:workspaceId/schedule/:id', ws('schedule:edit'), async (req, res) => {
    sendData(res, 200, await s.organize.updateScheduleEntry(req.workspace!, childId(req), parseInput(updateScheduleEntrySchema, req.body)));
  });
  router.delete('/:workspaceId/schedule/:id', ws('schedule:edit'), async (req, res) => {
    await s.organize.removeScheduleEntry(req.workspace!, childId(req));
    res.status(204).end();
  });
  router.post('/:workspaceId/schedule/:id/restore', ws('schedule:edit'), async (req, res) => {
    sendData(res, 200, await s.organize.removeScheduleEntry(req.workspace!, childId(req), true));
  });

  // ── Tasks ────────────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/tasks', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.workspaces.checklist(req.workspace!.workspaceId)));
  router.get('/:workspaceId/tasks/suggestions', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.taskSuggestions(req.workspace!.workspaceId)));
  router.post('/:workspaceId/tasks/suggestions', ws('tasks:manage'), async (req, res) => {
    sendData(res, 201, await s.organize.addSuggestedTasks(req.workspace!, parseInput(addSuggestedTasksSchema, req.body).keys));
  });
  router.post('/:workspaceId/tasks', member, async (req, res) => sendData(res, 201, await s.organize.addTask(prisma, req.workspace!, parseInput(createTaskSchema, req.body))));
  router.patch('/:workspaceId/tasks/:id', member, async (req, res) => {
    sendData(res, 200, await s.organize.updateTask(req.workspace!, childId(req), parseInput(updateTaskSchema, req.body)));
  });
  router.delete('/:workspaceId/tasks/:id', ws('tasks:manage'), async (req, res) => {
    await s.organize.removeTask(req.workspace!, childId(req));
    res.status(204).end();
  });
  router.post('/:workspaceId/tasks/:id/restore', ws('tasks:manage'), async (req, res) => {
    await s.organize.removeTask(req.workspace!, childId(req), true);
    res.status(204).end();
  });

  // ── Ideas ────────────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/ideas', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.ideas(req.workspace!.workspaceId)));
  router.post('/:workspaceId/ideas', ws('ideas:create'), async (req, res) => sendData(res, 201, await s.organize.addIdea(req.workspace!, parseInput(createIdeaSchema, req.body))));
  router.patch('/:workspaceId/ideas/:id', member, async (req, res) => {
    sendData(res, 200, await s.organize.updateIdea(req.workspace!, childId(req), parseInput(updateIdeaSchema, req.body)));
  });
  router.delete('/:workspaceId/ideas/:id', member, async (req, res) => {
    await s.organize.removeIdea(req.workspace!, childId(req));
    res.status(204).end();
  });
  router.post('/:workspaceId/collections', ws('ideas:create'), async (req, res) => {
    sendData(res, 201, await s.organize.addCollection(req.workspace!, parseInput(createCollectionSchema, req.body).name));
  });
  router.delete('/:workspaceId/collections/:id', ws('ideas:manage-any'), async (req, res) => {
    await s.organize.removeCollection(req.workspace!, childId(req));
    res.status(204).end();
  });

  // ── Guests ───────────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/guests', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.guests(req.workspace!.workspaceId, can(req.workspace!, 'guests:manage'))));
  router.get('/:workspaceId/guests/export.csv', ws('guests:manage', { write: false }), async (req, res) => {
    const csv = await s.organize.exportGuests(req.workspace!.workspaceId);
    res
      .status(200)
      .set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="guest-list.csv"', 'Cache-Control': 'private, no-store' })
      .send(`\uFEFF${csv}`);
  });
  router.post('/:workspaceId/guests/import', ws('guests:manage'), async (req, res) => {
    sendData(res, 200, await s.organize.importGuests(req.workspace!, parseInput(importGuestsSchema, req.body).csv));
  });
  router.post('/:workspaceId/guests/contacts', ws('guests:manage'), async (req, res) => {
    sendData(res, 200, await s.organize.addContacts(req.workspace!, parseInput(addContactsSchema, req.body)));
  });
  router.post('/:workspaceId/guests', ws('guests:manage'), async (req, res) => sendData(res, 201, await s.organize.addGuest(req.workspace!, parseInput(createGuestSchema, req.body))));
  router.patch('/:workspaceId/guests/:id', ws('guests:manage'), async (req, res) => {
    sendData(res, 200, await s.organize.updateGuest(req.workspace!, childId(req), parseInput(updateGuestSchema, req.body)));
  });
  router.delete('/:workspaceId/guests/:id', ws('guests:manage'), async (req, res) => {
    await s.organize.removeGuest(req.workspace!, childId(req));
    res.status(204).end();
  });

  // ── People ───────────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/people', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.people.people(req.workspace!)));
  router.post('/:workspaceId/invitations', ws('members:invite'), async (req, res) => {
    sendData(res, 201, await s.people.invite(req.workspace!, parseInput(createInvitationSchema, req.body), { ip: req.clientAddress, requestId: req.requestId }));
  });
  router.delete('/:workspaceId/invitations/:id', ws('members:invite'), async (req, res) => {
    await s.people.revoke(req.workspace!, childId(req));
    res.status(204).end();
  });
  router.patch('/:workspaceId/members/:userId', ws('members:manage'), async (req, res) => {
    await s.people.changeRole(req.workspace!, userIdParam(req), parseInput(updateMemberSchema, req.body).role);
    sendData(res, 200, await s.people.people(req.workspace!));
  });
  router.delete('/:workspaceId/members/:userId', ws('members:manage'), async (req, res) => {
    await s.people.removeMember(req.workspace!, userIdParam(req));
    res.status(204).end();
  });
  router.post('/:workspaceId/leave', ws('workspace:view', { write: false }), async (req, res) => {
    await s.people.removeMember(req.workspace!, req.workspace!.userId);
    res.status(204).end();
  });

  // ── Suggestions ──────────────────────────────────────────────────────────────────────────
  router.get('/:workspaceId/suggestions', ws('workspace:view'), async (req, res) => {
    sendData(res, 200, await s.suggestions.list(req.workspace!.workspaceId, parseInput(suggestionListQuerySchema, req.query).status));
  });
  router.post('/:workspaceId/suggestions', ws('suggestions:create'), async (req, res) => {
    sendData(res, 201, await s.suggestions.create(req.workspace!, parseInput(createSuggestionSchema, req.body)));
  });
  router.get('/:workspaceId/suggestions/:id', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.suggestions.detail(req.workspace!.workspaceId, childId(req))));
  router.patch('/:workspaceId/suggestions/:id', ws('suggestions:create'), async (req, res) => {
    sendData(res, 200, await s.suggestions.revise(req.workspace!, childId(req), parseInput(reviseSuggestionSchema, req.body)));
  });
  router.post('/:workspaceId/suggestions/:id/withdraw', ws('suggestions:create'), async (req, res) => {
    sendData(res, 200, await s.suggestions.withdraw(req.workspace!, childId(req), parseInput(versionBodySchema, req.body).version));
  });
  router.post('/:workspaceId/suggestions/:id/comments', ws('comments:create'), async (req, res) => {
    sendData(res, 201, await s.suggestions.comment(req.workspace!, childId(req), parseInput(createCommentSchema, req.body).body));
  });
  router.post('/:workspaceId/suggestions/:id/decision', ws('suggestions:decide'), async (req, res) => {
    const { decision, note, version } = parseInput(decideSuggestionSchema, req.body);
    sendData(res, 200, await s.suggestions.decide(req.workspace!, childId(req), decision, note ?? null, version));
  });

  // ── The invitation guests receive ────────────────────────────────────────────────────────
  router.get('/:workspaceId/guest-invitation', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.guestInvitation.get(req.workspace!)));
  router.put('/:workspaceId/guest-invitation', ws('guests:manage'), async (req, res) =>
    sendData(res, 200, await s.guestInvitation.save(req.workspace!, parseInput(saveGuestInvitationSchema, req.body))),
  );
  router.put('/:workspaceId/guest-invitation/link', ws('guests:manage'), async (req, res) =>
    sendData(res, 200, await s.guestInvitation.setLink(req.workspace!, parseInput(openLinkSchema, req.body))),
  );

  // ── Records, activity, files ─────────────────────────────────────────────────────────────
  router.get('/:workspaceId/records', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.records(req.workspace!.workspaceId)));
  router.post('/:workspaceId/records', ws('records:manage'), async (req, res) => sendData(res, 201, await s.organize.addRecord(req.workspace!, parseInput(createRecordSchema, req.body))));
  router.delete('/:workspaceId/records/:id', ws('records:manage'), async (req, res) => {
    await s.organize.removeRecord(req.workspace!, childId(req));
    res.status(204).end();
  });
  router.get('/:workspaceId/activity', ws('workspace:view'), async (req, res) => sendData(res, 200, await s.organize.activity(req.workspace!.workspaceId)));
  router.get('/:workspaceId/files/:id', ws('workspace:view'), async (req, res) => {
    const file = await s.organize.file(req.workspace!.workspaceId, childId(req));
    const disposition = file.mimeType === 'application/pdf' ? 'attachment' : 'inline';
    res
      .status(200)
      .set({
        'Content-Type': file.mimeType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'Cache-Control': 'private, max-age=300',
        ETag: `"${file.sha256}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox",
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
      .end(Buffer.from(file.data));
  });

  return router;
}

/** Invitation links and the signed-in person's own invitations and notifications. */
export function invitationRouter(s: WorkspaceServices): Router {
  const router = Router();
  router.get('/:token', async (req, res) => sendData(res, 200, await s.people.preview(String(req.params['token']))));
  router.post('/accept', requireAuth, async (req, res) => {
    sendData(res, 200, await s.people.accept(req.auth!.user, parseInput(acceptInvitationSchema, req.body)));
  });
  return router;
}

export function meRouter(s: WorkspaceServices): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/invitations', async (req, res) => sendData(res, 200, await s.people.mine(req.auth!.user)));
  router.get('/notifications', async (req, res) => {
    const { unread } = parseInput(notificationListQuerySchema, req.query);
    sendData(res, 200, await s.notifications.list(req.auth!.user.id, unread ?? false));
  });
  router.post('/notifications/read-all', async (req, res) => {
    await s.notifications.markAllRead(req.auth!.user.id);
    res.status(204).end();
  });
  router.post('/notifications/:id/read', async (req, res) => {
    await s.notifications.markRead(req.auth!.user.id, parseInput(z.object({ id: uuidSchema }), { id: req.params['id'] }).id);
    res.status(204).end();
  });
  router.get('/notification-preferences', async (req, res) => sendData(res, 200, await s.notifications.preferences(req.auth!.user.id)));
  router.put('/notification-preferences', async (req, res) => {
    sendData(res, 200, await s.notifications.setPreferences(req.auth!.user.id, parseInput(updateNotificationPreferencesSchema, req.body)));
  });
  return router;
}
