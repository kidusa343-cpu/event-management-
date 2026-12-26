import { VENDOR_CATEGORIES, VENDOR_CATEGORY_INFO, type VendorCategory } from './vendor-categories.js';

/**
 * My Event Workspace catalogue: event types, where it happens, plan categories, member roles and
 * the role → action matrix. The API is the only enforcement point; the web app uses the same matrix
 * solely to hide controls a member cannot use.
 */

export const WORKSPACE_EVENT_TYPES = ['WEDDING', 'BIRTHDAY', 'TRIP', 'CORPORATE', 'FESTIVAL', 'FAMILY', 'PRIVATE_PARTY', 'CUSTOM'] as const;
export type WorkspaceEventType = (typeof WORKSPACE_EVENT_TYPES)[number];

export const WORKSPACE_EVENT_TYPE_LABELS: Readonly<Record<WorkspaceEventType, string>> = {
  WEDDING: 'Wedding',
  BIRTHDAY: 'Birthday',
  TRIP: 'Vacation or trip',
  CORPORATE: 'Corporate event',
  FESTIVAL: 'Concert or festival',
  FAMILY: 'Family gathering',
  PRIVATE_PARTY: 'Private party',
  CUSTOM: 'Custom event or activity',
};

/** Where it happens. There is deliberately no "destination" choice; "Other place" never asks where. */
export const LOCATION_KINDS = ['HOME', 'OFFICE', 'VENUE', 'OTHER', 'UNDECIDED'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const LOCATION_KIND_LABELS: Readonly<Record<LocationKind, string>> = {
  HOME: 'My home',
  OFFICE: 'My office',
  VENUE: 'A venue',
  OTHER: 'Other place',
  UNDECIDED: 'Not decided yet',
};

/** Planning Studio categories: places first, then the vendor marketplace categories. */
export const PLAN_CATEGORIES = ['VENUES', ...VENDOR_CATEGORIES] as const;
export type PlanCategory = (typeof PLAN_CATEGORIES)[number];

export const PLAN_CATEGORY_LABELS: Readonly<Record<PlanCategory, string>> = {
  VENUES: 'Venues',
  ...(Object.fromEntries(VENDOR_CATEGORIES.map((c) => [c, VENDOR_CATEGORY_INFO[c].label])) as Record<VendorCategory, string>),
};

export const isVendorCategory = (c: PlanCategory): c is VendorCategory => c !== 'VENUES';

export const WORKSPACE_ROLES = ['OWNER', 'ADMIN', 'EDITOR', 'VIEWER'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
/** Roles an invitation can grant. Ownership is never transferred by invitation. */
export const INVITABLE_ROLES = ['ADMIN', 'EDITOR', 'VIEWER'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const WORKSPACE_ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  EDITOR: 'Editor',
  VIEWER: 'Viewer',
};

export const WORKSPACE_ACTIONS = [
  'workspace:view',
  /** Name, type, dates, location, guest estimate, budget, cover; archive, duplicate, delete. */
  'workspace:manage',
  /** The official plan: select, replace or remove chosen items; change a chosen item's configuration. */
  'plan:decide',
  /** Save alternatives for later and annotate items — never changes what is chosen. */
  'plan:save',
  /** The official schedule. */
  'schedule:edit',
  'tasks:manage',
  /** Status and subtasks of tasks assigned to oneself. */
  'tasks:work-assigned',
  'ideas:create',
  'ideas:manage-any',
  'guests:manage',
  /** Invite editors and viewers. */
  'members:invite',
  /** Invite admins, change roles, remove members. */
  'members:manage',
  'suggestions:create',
  /** Approve, decline or request changes — the owner alone, always. */
  'suggestions:decide',
  'comments:create',
  'records:manage',
  'files:upload',
  /** Accept a changed listing price into the plan. */
  'prices:accept',
] as const;
export type WorkspaceAction = (typeof WORKSPACE_ACTIONS)[number];

const ADMIN_ACTIONS: readonly WorkspaceAction[] = [
  'workspace:view',
  'plan:save',
  'tasks:manage',
  'tasks:work-assigned',
  'ideas:create',
  'ideas:manage-any',
  'guests:manage',
  'members:invite',
  'suggestions:create',
  'comments:create',
  'records:manage',
  'files:upload',
];
const EDITOR_ACTIONS: readonly WorkspaceAction[] = [
  'workspace:view',
  'tasks:work-assigned',
  'ideas:create',
  'suggestions:create',
  'comments:create',
  'files:upload',
];

const ROLE_ACTIONS: Readonly<Record<WorkspaceRole, ReadonlySet<WorkspaceAction>>> = {
  OWNER: new Set(WORKSPACE_ACTIONS),
  ADMIN: new Set(ADMIN_ACTIONS),
  EDITOR: new Set(EDITOR_ACTIONS),
  VIEWER: new Set<WorkspaceAction>(['workspace:view']),
};

export function canInWorkspace(role: WorkspaceRole, action: WorkspaceAction): boolean {
  return ROLE_ACTIONS[role].has(action);
}

/** Every action a role may perform, for the web app to show or hide controls. */
export function workspaceActionsFor(role: WorkspaceRole): WorkspaceAction[] {
  return WORKSPACE_ACTIONS.filter((a) => ROLE_ACTIONS[role].has(a));
}

/** Which roles an inviter may grant: the owner any; an admin only editor or viewer. */
export function canGrantRole(inviter: WorkspaceRole, granted: InvitableRole): boolean {
  if (inviter === 'OWNER') return true;
  return canInWorkspace(inviter, 'members:invite') && granted !== 'ADMIN';
}

// ── Items, prices, schedule, tasks, ideas, guests, suggestions ─────────────────────────────

/** Saving, selecting and booking are separate: saving never selects; selecting never books. */
export const PLAN_ITEM_STATUSES = ['SAVED', 'SELECTED'] as const;
export type PlanItemStatus = (typeof PLAN_ITEM_STATUSES)[number];

export const PLAN_ITEM_SOURCES = ['VENUE', 'VENDOR_OPTION', 'CUSTOM'] as const;
export type PlanItemSource = (typeof PLAN_ITEM_SOURCES)[number];

/**
 * LISTED — the listing's own published price for the chosen configuration.
 * AWAITING — not priced yet (missing details, no published price); never counted as a number.
 * CUSTOM — an amount the customer entered for something arranged outside the platform.
 * BOOKED — the agreed price of a confirmed booking.
 */
export const PRICE_STATUSES = ['LISTED', 'AWAITING', 'CUSTOM', 'BOOKED'] as const;
export type PriceStatus = (typeof PRICE_STATUSES)[number];

/** AVAILABLE, CHANGED (price differs from the snapshot), UNAVAILABLE (removed or unpublished). */
export const LISTING_STATES = ['AVAILABLE', 'CHANGED', 'UNAVAILABLE'] as const;
export type ListingState = (typeof LISTING_STATES)[number];

export const SCHEDULE_KINDS = ['ACTIVITY', 'APPOINTMENT', 'SETUP', 'VENDOR_ARRIVAL', 'TRAVEL', 'DEADLINE', 'REMINDER'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
export const SCHEDULE_KIND_LABELS: Readonly<Record<ScheduleKind, string>> = {
  ACTIVITY: 'Activity',
  APPOINTMENT: 'Appointment',
  SETUP: 'Setup & preparation',
  VENDOR_ARRIVAL: 'Vendor arrival',
  TRAVEL: 'Travel & transport',
  DEADLINE: 'Deadline',
  REMINDER: 'Reminder',
};

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE', 'NOT_NEEDED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Completed',
  NOT_NEEDED: 'Not needed',
};
export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const IDEA_STATUSES = ['UNDECIDED', 'CONSIDERING', 'SELECTED'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export const IDEA_KINDS = ['MARKETPLACE_PHOTO', 'UPLOAD', 'LINK', 'NOTE'] as const;
export type IdeaKind = (typeof IDEA_KINDS)[number];

export const GUEST_INVITATION_STATUSES = ['NOT_INVITED', 'INVITED'] as const;
export const GUEST_RSVPS = ['PENDING', 'ATTENDING', 'DECLINED', 'MAYBE'] as const;
export type GuestRsvp = (typeof GUEST_RSVPS)[number];
export const GUEST_GROUP_PRESETS = ['Family', 'Friends', 'Colleagues'] as const;

export const SUGGESTION_KINDS = ['PLACE', 'VENDOR', 'TRANSPORT', 'SCHEDULE', 'BUDGET', 'TASK', 'ACTIVITY', 'INSPIRATION', 'GENERAL'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export const SUGGESTION_KIND_LABELS: Readonly<Record<SuggestionKind, string>> = {
  PLACE: 'Place',
  VENDOR: 'Vendor',
  TRANSPORT: 'Transportation',
  SCHEDULE: 'Schedule',
  BUDGET: 'Budget',
  TASK: 'Task',
  ACTIVITY: 'Activity',
  INSPIRATION: 'Inspiration',
  GENERAL: 'Idea',
};
export const SUGGESTION_STATUSES = ['PENDING', 'APPROVED', 'DECLINED', 'CHANGES_REQUESTED', 'WITHDRAWN'] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
export const SUGGESTION_STATUS_LABELS: Readonly<Record<SuggestionStatus, string>> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  DECLINED: 'Declined',
  CHANGES_REQUESTED: 'Changes requested',
  WITHDRAWN: 'Withdrawn',
};

export const RECORD_KINDS = ['BOOKING_CONFIRMATION', 'VENDOR_DETAILS', 'RECEIPT', 'INVOICE', 'CONTRACT', 'DOCUMENT', 'IMPORTANT_DATE', 'PRICE_CHANGE'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
/** Record kinds a member may file by hand; booking confirmations and price changes come from the system. */
export const MANUAL_RECORD_KINDS = ['VENDOR_DETAILS', 'RECEIPT', 'INVOICE', 'CONTRACT', 'DOCUMENT', 'IMPORTANT_DATE'] as const;
export const RECORD_KIND_LABELS: Readonly<Record<RecordKind, string>> = {
  BOOKING_CONFIRMATION: 'Booking confirmation',
  VENDOR_DETAILS: 'Vendor details',
  RECEIPT: 'Receipt',
  INVOICE: 'Invoice',
  CONTRACT: 'Contract',
  DOCUMENT: 'Document',
  IMPORTANT_DATE: 'Important date',
  PRICE_CHANGE: 'Price change',
};

export const NOTIFICATION_KINDS = ['INVITATION', 'SUGGESTION', 'COMMENT', 'DECISION', 'TASK_ASSIGNED', 'DEADLINE', 'BOOKING', 'PRICE_CHANGE'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const NOTIFICATION_KIND_LABELS: Readonly<Record<NotificationKind, string>> = {
  INVITATION: 'Invitations',
  SUGGESTION: 'New suggestions',
  COMMENT: 'Comments and discussion',
  DECISION: 'Decisions on my suggestions',
  TASK_ASSIGNED: 'Tasks assigned to me',
  DEADLINE: 'Approaching deadlines',
  BOOKING: 'Booking confirmations',
  PRICE_CHANGE: 'Price changes',
};

export const INVITATION_CHANNELS = ['ACCOUNT', 'PHONE', 'LINK'] as const;
export type InvitationChannel = (typeof INVITATION_CHANNELS)[number];

export const ATTACHMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export type AttachmentMimeType = (typeof ATTACHMENT_MIME_TYPES)[number];
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

// ── Optional suggested tasks per event type ────────────────────────────────────────────────

export interface TaskSuggestion {
  key: string;
  title: string;
  /** Suggested due date: this many days before the event (when it has a date). */
  daysBefore: number;
  category?: PlanCategory;
}

const common = {
  guests: { key: 'guest-list', title: 'Draft the guest list', daysBefore: 60 },
  budget: { key: 'set-budget', title: 'Agree an overall budget', daysBefore: 90 },
  confirm: { key: 'confirm-vendors', title: 'Confirm times with everyone involved', daysBefore: 7 },
} satisfies Record<string, TaskSuggestion>;

export const TASK_SUGGESTIONS: Readonly<Record<WorkspaceEventType, readonly TaskSuggestion[]>> = {
  WEDDING: [
    common.budget,
    common.guests,
    { key: 'book-venue', title: 'Choose the ceremony and reception places', daysBefore: 180, category: 'VENUES' },
    { key: 'catering-tasting', title: 'Arrange a catering tasting', daysBefore: 120, category: 'FOOD_CATERING' },
    { key: 'photographer', title: 'Choose a photographer', daysBefore: 150, category: 'PHOTOGRAPHY_MEDIA' },
    { key: 'wedding-car', title: 'Arrange the wedding car', daysBefore: 60, category: 'TRANSPORTATION' },
    { key: 'invitations', title: 'Send invitations', daysBefore: 70, category: 'OTHER_SERVICES' },
    { key: 'decor', title: 'Agree flowers and decoration', daysBefore: 90, category: 'DECORATION_SETUP' },
    common.confirm,
  ],
  BIRTHDAY: [
    common.guests,
    { key: 'choose-place', title: 'Decide where to celebrate', daysBefore: 30, category: 'VENUES' },
    { key: 'cake', title: 'Order the cake', daysBefore: 14, category: 'FOOD_CATERING' },
    { key: 'music', title: 'Sort out music or entertainment', daysBefore: 21, category: 'ENTERTAINMENT' },
    { key: 'decorations', title: 'Plan the decorations', daysBefore: 10, category: 'DECORATION_SETUP' },
  ],
  TRIP: [
    common.budget,
    { key: 'stay', title: 'Book somewhere to stay', daysBefore: 60, category: 'ACCOMMODATION' },
    { key: 'transport', title: 'Arrange transport', daysBefore: 30, category: 'TRANSPORTATION' },
    { key: 'activities', title: 'Pick activities', daysBefore: 21, category: 'ACTIVITIES_EXPERIENCES' },
    { key: 'documents', title: 'Check travel documents', daysBefore: 45 },
  ],
  CORPORATE: [
    common.budget,
    { key: 'venue', title: 'Choose the venue', daysBefore: 90, category: 'VENUES' },
    { key: 'av', title: 'Book sound, screens and lighting', daysBefore: 45, category: 'RENTALS_EQUIPMENT' },
    { key: 'catering', title: 'Choose catering', daysBefore: 45, category: 'FOOD_CATERING' },
    { key: 'agenda', title: 'Publish the agenda', daysBefore: 21 },
    common.confirm,
  ],
  FESTIVAL: [
    common.budget,
    { key: 'site', title: 'Secure the site', daysBefore: 120, category: 'VENUES' },
    { key: 'stage', title: 'Hire stage, sound and lighting', daysBefore: 60, category: 'RENTALS_EQUIPMENT' },
    { key: 'lineup', title: 'Confirm the line-up', daysBefore: 60, category: 'ENTERTAINMENT' },
    { key: 'shuttles', title: 'Organise shuttles', daysBefore: 30, category: 'TRANSPORTATION' },
  ],
  FAMILY: [
    common.guests,
    { key: 'place', title: 'Decide where to gather', daysBefore: 30, category: 'VENUES' },
    { key: 'food', title: 'Plan the food', daysBefore: 14, category: 'FOOD_CATERING' },
    { key: 'stay', title: 'Find rooms for relatives travelling in', daysBefore: 30, category: 'ACCOMMODATION' },
  ],
  PRIVATE_PARTY: [
    common.guests,
    { key: 'place', title: 'Decide where to host it', daysBefore: 30, category: 'VENUES' },
    { key: 'drinks-food', title: 'Plan food and drinks', daysBefore: 14, category: 'FOOD_CATERING' },
    { key: 'music', title: 'Book music', daysBefore: 21, category: 'ENTERTAINMENT' },
  ],
  CUSTOM: [common.budget, { key: 'first-steps', title: 'Write down the first three things to arrange', daysBefore: 30 }],
};
