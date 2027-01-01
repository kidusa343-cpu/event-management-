/** Versioned REST API contract constants shared by backend and frontend. */
export const API_VERSION = 'v1' as const;
export const API_PREFIX = `/api/${API_VERSION}` as const;

export const HEADERS = {
  requestId: 'x-request-id',
  csrf: 'x-csrf-token',
  idempotencyKey: 'idempotency-key',
  /** Web server → API only: proves that the request comes from the web server (WEB_API_KEY)… */
  webKey: 'x-web-key',
  /** …which then says which visitor's address it is acting for. Ignored without the key. */
  clientAddress: 'x-client-address',
} as const;

export const COOKIES = {
  session: 'sid',
  csrf: 'csrf_token',
} as const;

/** Paths relative to API_PREFIX (health is additionally mounted at the root). */
export const ROUTES = {
  health: {
    live: '/health/live',
    ready: '/health/ready',
  },
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    logout: '/auth/logout',
    me: '/auth/me',
    verifyEmail: '/auth/email/verify',
    resendVerification: '/auth/email/resend',
    forgotPassword: '/auth/password/forgot',
    resetPassword: '/auth/password/reset',
  },
  organizations: {
    collection: '/organizations',
    item: (orgId: string) => `/organizations/${encodeURIComponent(orgId)}`,
    members: (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/members`,
  },
  admin: {
    auditLogs: '/admin/audit-logs',
  },
  /** Countries and cities with published listings, for the destination filter. */
  destinations: '/destinations',
  flights: { service: '/flights', offers: '/flights/offers' },
  venues: {
    collection: '/venues',
    bySlug: (slug: string) => `/venues/${encodeURIComponent(slug)}`,
    availability: (venueId: string) => `/venues/${encodeURIComponent(venueId)}/availability`,
    quote: (venueId: string) => `/venues/${encodeURIComponent(venueId)}/quote`,
    periods: (venueId: string) => `/venues/${encodeURIComponent(venueId)}/periods`,
    calendar: (venueId: string) => `/venues/${encodeURIComponent(venueId)}/calendar`,
  },
  vendors: {
    collection: '/vendors',
    categories: '/vendors/categories',
    bySlug: (slug: string) => `/vendors/${encodeURIComponent(slug)}`,
    optionAvailability: (slug: string, option: string) => `/vendors/${encodeURIComponent(slug)}/options/${encodeURIComponent(option)}/availability`,
  },
  /** Immediate bookings: the server re-checks availability and reserves the slot at once. */
  instantBookings: {
    venue: '/bookings/venue',
    vendor: '/bookings/vendor',
    vendorMine: '/bookings/vendor',
    cancelVenue: (id: string) => `/bookings/venue/${encodeURIComponent(id)}/cancel`,
    cancelVendor: (id: string) => `/bookings/vendor/${encodeURIComponent(id)}/cancel`,
    flight: '/bookings/flight',
    cancelFlight: (id: string) => `/bookings/flight/${encodeURIComponent(id)}/cancel`,
  },
  supplier: {
    availability: (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/availability`,
    venuePeriods: (orgId: string, venueId: string) => `/organizations/${encodeURIComponent(orgId)}/venues/${encodeURIComponent(venueId)}/periods`,
    venueBlocked: (orgId: string, venueId: string) => `/organizations/${encodeURIComponent(orgId)}/venues/${encodeURIComponent(venueId)}/blocked-dates`,
    venueBlockedDate: (orgId: string, venueId: string, date: string) =>
      `/organizations/${encodeURIComponent(orgId)}/venues/${encodeURIComponent(venueId)}/blocked-dates/${encodeURIComponent(date)}`,
    optionPeriods: (orgId: string, optionId: string) => `/organizations/${encodeURIComponent(orgId)}/options/${encodeURIComponent(optionId)}/periods`,
    optionBlocked: (orgId: string, optionId: string) => `/organizations/${encodeURIComponent(orgId)}/options/${encodeURIComponent(optionId)}/blocked-dates`,
    optionBlockedDate: (orgId: string, optionId: string, date: string) =>
      `/organizations/${encodeURIComponent(orgId)}/options/${encodeURIComponent(optionId)}/blocked-dates/${encodeURIComponent(date)}`,
  },
  /** The vendor website: everything one business manages, always scoped to its organization. */
  business: {
    dashboard: (orgId: string) => `${org(orgId)}/dashboard`,
    profile: (orgId: string) => `${org(orgId)}/profile`,
    photos: (orgId: string) => `${org(orgId)}/photos`,
    listings: (orgId: string) => `${org(orgId)}/listings`,
    listing: (orgId: string, id: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}`,
    listingPhotos: (orgId: string, id: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}/photos`,
    publish: (orgId: string, id: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}/publish`,
    unpublish: (orgId: string, id: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}/unpublish`,
    options: (orgId: string, id: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}/options`,
    option: (orgId: string, id: string, optionId: string) => `${org(orgId)}/listings/${encodeURIComponent(id)}/options/${encodeURIComponent(optionId)}`,
    calendar: (orgId: string, target: 'venue' | 'listing' | 'option', id: string) => `${org(orgId)}/calendar/${target}/${encodeURIComponent(id)}`,
    calendarDates: (orgId: string, target: 'venue' | 'listing' | 'option', id: string) => `${org(orgId)}/calendar/${target}/${encodeURIComponent(id)}/dates`,
    bookings: (orgId: string) => `${org(orgId)}/bookings`,
    booking: (orgId: string, source: 'REQUEST' | 'VENUE' | 'VENDOR', id: string) => `${org(orgId)}/bookings/${source}/${encodeURIComponent(id)}`,
    cancelBooking: (orgId: string, source: 'VENUE' | 'VENDOR', id: string) => `${org(orgId)}/bookings/${source}/${encodeURIComponent(id)}/cancel`,
  },
  /** Listing photos are public (they are shown on published listings) and never change once uploaded. */
  photos: { item: (id: string) => `/photos/${encodeURIComponent(id)}` },
  selections: {
    collection: '/me/selections',
    item: (venueId: string) => `/me/selections/${encodeURIComponent(venueId)}`,
  },
  bookingRequests: {
    collection: '/booking-requests',
    item: (id: string) => `/booking-requests/${encodeURIComponent(id)}`,
    withdraw: (id: string) => `/booking-requests/${encodeURIComponent(id)}/withdraw`,
  },
  bookings: { collection: '/bookings' },
  events: {
    collection: '/events',
    item: (id: string) => `/events/${encodeURIComponent(id)}`,
  },
  manage: {
    bookingRequests: (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/booking-requests`,
    accept: (orgId: string, id: string) =>
      `/organizations/${encodeURIComponent(orgId)}/booking-requests/${encodeURIComponent(id)}/accept`,
    decline: (orgId: string, id: string) =>
      `/organizations/${encodeURIComponent(orgId)}/booking-requests/${encodeURIComponent(id)}/decline`,
  },
  workspaces: {
    collection: '/workspaces',
    item: (id: string) => ws(id),
    overview: (id: string) => `${ws(id)}/overview`,
    duplicate: (id: string) => `${ws(id)}/duplicate`,
    archive: (id: string) => `${ws(id)}/archive`,
    restore: (id: string) => `${ws(id)}/restore`,
    items: (id: string) => `${ws(id)}/items`,
    planItem: (id: string, itemId: string) => `${ws(id)}/items/${encodeURIComponent(itemId)}`,
    itemRestore: (id: string, itemId: string) => `${ws(id)}/items/${encodeURIComponent(itemId)}/restore`,
    itemReplace: (id: string, itemId: string) => `${ws(id)}/items/${encodeURIComponent(itemId)}/replace`,
    itemAcceptPrice: (id: string, itemId: string) => `${ws(id)}/items/${encodeURIComponent(itemId)}/accept-price`,
    importSelections: (id: string) => `${ws(id)}/items/import-selections`,
    bookings: (id: string) => `${ws(id)}/bookings`,
    budget: (id: string) => `${ws(id)}/budget`,
    schedule: (id: string) => `${ws(id)}/schedule`,
    scheduleEntry: (id: string, entryId: string) => `${ws(id)}/schedule/${encodeURIComponent(entryId)}`,
    tasks: (id: string) => `${ws(id)}/tasks`,
    task: (id: string, taskId: string) => `${ws(id)}/tasks/${encodeURIComponent(taskId)}`,
    taskSuggestions: (id: string) => `${ws(id)}/tasks/suggestions`,
    ideas: (id: string) => `${ws(id)}/ideas`,
    idea: (id: string, ideaId: string) => `${ws(id)}/ideas/${encodeURIComponent(ideaId)}`,
    collections: (id: string) => `${ws(id)}/collections`,
    ideaCollection: (id: string, collectionId: string) => `${ws(id)}/collections/${encodeURIComponent(collectionId)}`,
    guests: (id: string) => `${ws(id)}/guests`,
    guest: (id: string, guestId: string) => `${ws(id)}/guests/${encodeURIComponent(guestId)}`,
    guestImport: (id: string) => `${ws(id)}/guests/import`,
    guestExport: (id: string) => `${ws(id)}/guests/export.csv`,
    guestContacts: (id: string) => `${ws(id)}/guests/contacts`,
    guestInvitation: (id: string) => `${ws(id)}/guest-invitation`,
    guestInvitationLink: (id: string) => `${ws(id)}/guest-invitation/link`,
    people: (id: string) => `${ws(id)}/people`,
    invitations: (id: string) => `${ws(id)}/invitations`,
    invitation: (id: string, invitationId: string) => `${ws(id)}/invitations/${encodeURIComponent(invitationId)}`,
    member: (id: string, userId: string) => `${ws(id)}/members/${encodeURIComponent(userId)}`,
    leave: (id: string) => `${ws(id)}/leave`,
    suggestions: (id: string) => `${ws(id)}/suggestions`,
    suggestion: (id: string, sid: string) => `${ws(id)}/suggestions/${encodeURIComponent(sid)}`,
    suggestionDecision: (id: string, sid: string) => `${ws(id)}/suggestions/${encodeURIComponent(sid)}/decision`,
    suggestionWithdraw: (id: string, sid: string) => `${ws(id)}/suggestions/${encodeURIComponent(sid)}/withdraw`,
    suggestionComments: (id: string, sid: string) => `${ws(id)}/suggestions/${encodeURIComponent(sid)}/comments`,
    records: (id: string) => `${ws(id)}/records`,
    record: (id: string, recordId: string) => `${ws(id)}/records/${encodeURIComponent(recordId)}`,
    activity: (id: string) => `${ws(id)}/activity`,
    files: (id: string) => `${ws(id)}/files`,
    file: (id: string, fileId: string) => `${ws(id)}/files/${encodeURIComponent(fileId)}`,
  },
  invitations: {
    preview: (token: string) => `/invitations/${encodeURIComponent(token)}`,
    accept: '/invitations/accept',
    mine: '/me/invitations',
  },
  /** Invitations as guests open them: no account, the key in the link is the permission. */
  rsvp: {
    invitation: (token: string) => `/rsvp/${encodeURIComponent(token)}`,
    picture: (token: string) => `/rsvp/${encodeURIComponent(token)}/picture`,
  },
  notifications: {
    collection: '/me/notifications',
    read: (id: string) => `/me/notifications/${encodeURIComponent(id)}/read`,
    readAll: '/me/notifications/read-all',
    preferences: '/me/notification-preferences',
  },
} as const;

function org(id: string): string {
  return `/organizations/${encodeURIComponent(id)}`;
}

function ws(id: string): string {
  return `/workspaces/${encodeURIComponent(id)}`;
}

export const SAFE_HTTP_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

export function apiPath(path: string): string {
  return `${API_PREFIX}${path}`;
}
