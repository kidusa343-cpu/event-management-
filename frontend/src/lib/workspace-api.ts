/**
 * Browser-side calls to the workspace API. Every response is validated against the shared contract;
 * every change carries the version it was made against (the server answers 409 if someone else
 * saved first). Prices are never sent: the server computes them from the marketplace.
 */
import {
  COOKIES,
  HEADERS,
  ROUTES,
  apiPath,
  attachmentSchema,
  collectionSchema,
  type createWorkspaceSchema,
  createdInvitationSchema,
  contactsAddedSchema,
  errorResponseSchema,
  guestInvitationSchema,
  guestListSchema,
  guestSchema,
  ideaSchema,
  notificationPreferencesSchema,
  peopleSchema,
  planItemSchema,
  planSchema,
  scheduleEntrySchema,
  suggestionDetailSchema,
  taskSchema,
  workspaceCardSchema,
  workspaceRecordSchema,
  workspaceSchema,
  type AddPlanItemInput,
  type CreateGuestInput,
  type CreateIdeaInput,
  type CreateInvitationInput,
  type CreateRecordInput,
  type CreateScheduleEntryInput,
  type CreateSuggestionInput,
  type CreateTaskInput,
  type AddContactsInput,
  type NotificationKind,
  type SaveGuestInvitationInput,
  type UpdateGuestInput,
  type UpdateIdeaInput,
  type UpdatePlanItemInput,
  type UpdateScheduleEntryInput,
  type UpdateTaskInput,
  type UpdateWorkspaceInput,
} from '@event-platform/shared';
import { z } from 'zod';
import { ApiError, apiRequest, readCookie } from './api-client';

const W = ROUTES.workspaces;
const none = z.undefined();

export const workspaceApi = {
  create: (body: z.input<typeof createWorkspaceSchema>) => apiRequest('POST', W.collection, { body, schema: workspaceSchema }),
  update: (id: string, body: UpdateWorkspaceInput) => apiRequest('PATCH', W.item(id), { body, schema: workspaceSchema }),
  archive: (id: string, version: number) => apiRequest('POST', W.archive(id), { body: { version }, schema: workspaceSchema }),
  restore: (id: string, version: number) => apiRequest('POST', W.restore(id), { body: { version }, schema: workspaceSchema }),
  duplicate: (id: string) => apiRequest('POST', W.duplicate(id), { body: {}, schema: workspaceSchema }),
  remove: (id: string, version: number) => apiRequest('DELETE', W.item(id), { body: { version }, schema: none }),
  list: () => apiRequest('GET', W.collection, { schema: z.array(workspaceCardSchema) }),

  addItem: (id: string, body: Partial<AddPlanItemInput> & { source: AddPlanItemInput['source'] }) => apiRequest('POST', W.items(id), { body, schema: planItemSchema }),
  updateItem: (id: string, itemId: string, body: UpdatePlanItemInput) => apiRequest('PATCH', W.planItem(id, itemId), { body, schema: planItemSchema }),
  removeItem: (id: string, itemId: string, version: number) => apiRequest('DELETE', W.planItem(id, itemId), { body: { version }, schema: none }),
  restoreItem: (id: string, itemId: string) => apiRequest('POST', W.itemRestore(id, itemId), { body: {}, schema: planItemSchema }),
  replaceItem: (id: string, itemId: string, replacementId: string, version: number) =>
    apiRequest('POST', W.itemReplace(id, itemId), { body: { replacementId, version }, schema: planSchema }),
  acceptPrice: (id: string, itemId: string, version: number) => apiRequest('POST', W.itemAcceptPrice(id, itemId), { body: { version }, schema: planItemSchema }),
  importSelections: (id: string) => apiRequest('POST', W.importSelections(id), { body: {}, schema: z.object({ added: z.number() }) }),

  addEntry: (id: string, body: CreateScheduleEntryInput) => apiRequest('POST', W.schedule(id), { body, schema: scheduleEntrySchema }),
  updateEntry: (id: string, entryId: string, body: UpdateScheduleEntryInput) => apiRequest('PATCH', W.scheduleEntry(id, entryId), { body, schema: scheduleEntrySchema }),
  removeEntry: (id: string, entryId: string) => apiRequest('DELETE', W.scheduleEntry(id, entryId), { body: {}, schema: none }),
  restoreEntry: (id: string, entryId: string) => apiRequest('POST', `${W.scheduleEntry(id, entryId)}/restore`, { body: {}, schema: scheduleEntrySchema }),

  addTask: (id: string, body: CreateTaskInput) => apiRequest('POST', W.tasks(id), { body, schema: taskSchema }),
  updateTask: (id: string, taskId: string, body: UpdateTaskInput) => apiRequest('PATCH', W.task(id, taskId), { body, schema: taskSchema }),
  removeTask: (id: string, taskId: string) => apiRequest('DELETE', W.task(id, taskId), { body: {}, schema: none }),
  restoreTask: (id: string, taskId: string) => apiRequest('POST', `${W.task(id, taskId)}/restore`, { body: {}, schema: none }),
  addSuggestedTasks: (id: string, keys: string[]) => apiRequest('POST', W.taskSuggestions(id), { body: { keys }, schema: z.array(taskSchema) }),

  addIdea: (id: string, body: CreateIdeaInput) => apiRequest('POST', W.ideas(id), { body, schema: ideaSchema }),
  updateIdea: (id: string, ideaId: string, body: UpdateIdeaInput) => apiRequest('PATCH', W.idea(id, ideaId), { body, schema: ideaSchema }),
  removeIdea: (id: string, ideaId: string) => apiRequest('DELETE', W.idea(id, ideaId), { body: {}, schema: none }),
  addCollection: (id: string, name: string) => apiRequest('POST', W.collections(id), { body: { name }, schema: collectionSchema }),

  addGuest: (id: string, body: CreateGuestInput) => apiRequest('POST', W.guests(id), { body, schema: guestSchema }),
  updateGuest: (id: string, guestId: string, body: UpdateGuestInput) => apiRequest('PATCH', W.guest(id, guestId), { body, schema: guestSchema }),
  removeGuest: (id: string, guestId: string) => apiRequest('DELETE', W.guest(id, guestId), { body: {}, schema: none }),
  addContacts: (id: string, body: AddContactsInput) => apiRequest('POST', W.guestContacts(id), { body, schema: contactsAddedSchema }),
  guests: (id: string) => apiRequest('GET', W.guests(id), { schema: guestListSchema }),
  setInvitationLink: (id: string, body: { on: boolean; version: number }) => apiRequest('PUT', W.guestInvitationLink(id), { body, schema: guestInvitationSchema }),
  saveGuestInvitation: (id: string, body: SaveGuestInvitationInput) => apiRequest('PUT', W.guestInvitation(id), { body, schema: guestInvitationSchema }),
  importGuests: (id: string, csv: string) =>
    apiRequest('POST', W.guestImport(id), {
      body: { csv },
      schema: z.object({ added: z.number(), skipped: z.number(), errors: z.array(z.object({ line: z.number(), message: z.string() })) }),
    }),

  invite: (id: string, body: CreateInvitationInput) => apiRequest('POST', W.invitations(id), { body, schema: createdInvitationSchema }),
  revokeInvitation: (id: string, invitationId: string) => apiRequest('DELETE', W.invitation(id, invitationId), { body: {}, schema: none }),
  changeRole: (id: string, userId: string, role: 'ADMIN' | 'EDITOR' | 'VIEWER') => apiRequest('PATCH', W.member(id, userId), { body: { role }, schema: peopleSchema }),
  removeMember: (id: string, userId: string) => apiRequest('DELETE', W.member(id, userId), { body: {}, schema: none }),
  leave: (id: string) => apiRequest('POST', W.leave(id), { body: {}, schema: none }),
  acceptInvitation: (ref: { token: string } | { invitationId: string }) => apiRequest('POST', ROUTES.invitations.accept, { body: ref, schema: z.object({ workspaceId: z.string() }) }),

  suggest: (id: string, body: CreateSuggestionInput) => apiRequest('POST', W.suggestions(id), { body, schema: suggestionDetailSchema }),
  suggestion: (id: string, sid: string) => apiRequest('GET', W.suggestion(id, sid), { schema: suggestionDetailSchema }),
  decide: (id: string, sid: string, decision: 'APPROVE' | 'DECLINE' | 'REQUEST_CHANGES', version: number, note?: string) =>
    apiRequest('POST', W.suggestionDecision(id, sid), { body: { decision, version, ...(note ? { note } : {}) }, schema: suggestionDetailSchema }),
  withdraw: (id: string, sid: string, version: number) => apiRequest('POST', W.suggestionWithdraw(id, sid), { body: { version }, schema: suggestionDetailSchema }),
  revise: (id: string, sid: string, body: { title?: string; description?: string | null; reason?: string | null; version: number }) =>
    apiRequest('PATCH', W.suggestion(id, sid), { body, schema: suggestionDetailSchema }),
  comment: (id: string, sid: string, body: string) => apiRequest('POST', W.suggestionComments(id, sid), { body: { body }, schema: suggestionDetailSchema }),

  addRecord: (id: string, body: CreateRecordInput) => apiRequest('POST', W.records(id), { body, schema: workspaceRecordSchema }),
  removeRecord: (id: string, recordId: string) => apiRequest('DELETE', W.record(id, recordId), { body: {}, schema: none }),

  markRead: (notificationId: string) => apiRequest('POST', ROUTES.notifications.read(notificationId), { body: {}, schema: none }),
  markAllRead: () => apiRequest('POST', ROUTES.notifications.readAll, { body: {}, schema: none }),
  setPreferences: (prefs: Partial<Record<NotificationKind, boolean>>) => apiRequest('PUT', ROUTES.notifications.preferences, { body: prefs, schema: notificationPreferencesSchema }),
};

/**
 * Uploads an image or PDF as raw bytes (the one non-JSON request). The server checks the file's real
 * content, not just its name or declared type.
 */
export async function uploadFile(workspaceId: string, file: File) {
  const headers: Record<string, string> = { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), Accept: 'application/json' };
  const csrf = readCookie(COOKIES.csrf);
  if (csrf) headers[HEADERS.csrf] = csrf;
  let res: Response;
  try {
    res = await fetch(apiPath(W.files(workspaceId)), { method: 'POST', headers, body: file, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection.');
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = errorResponseSchema.safeParse(json);
    if (err.success) throw new ApiError(res.status, err.data.error.code, err.data.error.message, err.data.error.requestId);
    throw new ApiError(res.status, res.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_RESPONSE', 'Upload failed');
  }
  const parsed = z.object({ data: attachmentSchema }).safeParse(json);
  if (!parsed.success) throw new ApiError(res.status, 'INVALID_RESPONSE', 'Unexpected response from server');
  return parsed.data.data;
}

/** Messages for workspace-specific failures; everything else falls back to the general copy. */
export function workspaceMessageFor(error: unknown, fallback: (e: unknown) => string): string {
  if (error instanceof ApiError) {
    if (error.code === 'VERSION_CONFLICT') return 'Someone else just changed this. We reloaded the latest version — please try again.';
    if (error.code === 'FILE_REJECTED') return error.message;
    if (error.code === 'PAYLOAD_TOO_LARGE') return 'Files can be up to 5 MB.';
    if (error.code === 'INVALID_STATE_TRANSITION' || error.code === 'CONFLICT') return error.message;
    if (error.code === 'EMAIL_NOT_VERIFIED') return 'Please confirm your email address first. You can ask for a new link on your account page.';
    if (error.code === 'PRICE_CHANGED') return 'The listed price changed since this was suggested. Review the new price, then approve again.';
    if (error.code === 'VALIDATION_ERROR' && error.details?.[0]) return error.details[0].message;
  }
  return fallback(error);
}
