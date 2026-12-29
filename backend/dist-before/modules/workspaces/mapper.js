import { bookingWhenLabel, localDateOf, planCategorySchema, suggestionProposalSchema, withCompletion, workspaceActionsFor, } from '@event-platform/shared';
import { z } from 'zod';
import { pendingPriceSchema, priceLinesSchema, storedVendorConfigSchema, storedVenueConfigSchema } from './pricing.js';
export const PERSON = { select: { id: true, displayName: true } };
const person = (p) => (p ? { id: p.id, displayName: p.displayName } : null);
export const iso = (d) => d.toISOString();
export const isoOrNull = (d) => (d ? d.toISOString() : null);
export const dateOnly = (d) => (d ? d.toISOString().slice(0, 10) : null);
export const toDate = (v) => new Date(`${v}T00:00:00Z`);
export const toDateOrNull = (v) => (v === null || v === undefined ? v : toDate(v));
// ── Workspace ──────────────────────────────────────────────────────────────────────────────
export const WORKSPACE_SELECT = {
    id: true,
    name: true,
    eventType: true,
    customTypeLabel: true,
    locationKind: true,
    locationNote: true,
    startDate: true,
    endDate: true,
    guestEstimate: true,
    budgetMinor: true,
    currency: true,
    description: true,
    coverImage: true,
    status: true,
    version: true,
    createdAt: true,
    updatedAt: true,
    owner: PERSON,
};
/** Explicit cover, else the photo of the first chosen item with one. */
export function toWorkspace(w, role, fallbackCover = null) {
    return {
        id: w.id,
        name: w.name,
        eventType: w.eventType,
        customTypeLabel: w.customTypeLabel,
        locationKind: w.locationKind,
        locationNote: w.locationNote,
        startDate: dateOnly(w.startDate),
        endDate: dateOnly(w.endDate),
        guestEstimate: w.guestEstimate,
        budgetMinor: w.budgetMinor,
        currency: w.currency,
        description: w.description,
        cover: w.coverImage ? { url: w.coverImage, alt: w.name, credit: null } : fallbackCover ? { ...fallbackCover, credit: null } : null,
        coverImage: w.coverImage,
        status: w.status,
        role,
        actions: workspaceActionsFor(role),
        owner: { id: w.owner.id, displayName: w.owner.displayName },
        version: w.version,
        createdAt: iso(w.createdAt),
        updatedAt: iso(w.updatedAt),
    };
}
// ── Plan items ─────────────────────────────────────────────────────────────────────────────
export const ITEM_SELECT = {
    id: true,
    workspaceId: true,
    category: true,
    status: true,
    source: true,
    title: true,
    subtitle: true,
    providerName: true,
    imageUrl: true,
    imageAlt: true,
    venueId: true,
    vendorId: true,
    listingSlug: true,
    optionSlug: true,
    configuration: true,
    priceStatus: true,
    priceCurrency: true,
    priceLines: true,
    priceTotalMinor: true,
    pricedAt: true,
    priceNote: true,
    listingState: true,
    pendingPrice: true,
    notes: true,
    bookingId: true,
    booking: { select: { id: true, status: true, totalMinor: true, currency: true, period: true, startsAt: true, venue: { select: { timezone: true } } } },
    vendorBookingId: true,
    vendorBooking: { select: { id: true, status: true, totalMinor: true, currency: true, period: true, startDate: true, endDate: true } },
    details: true,
    location: true,
    addedBy: PERSON,
    version: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
};
export function itemHref(i) {
    if (i.source === 'VENUE' && i.venueId && i.listingSlug)
        return `/venues/${i.listingSlug}`;
    if (i.source === 'VENDOR_OPTION' && i.vendorId && i.listingSlug)
        return `/vendors/${i.listingSlug}${i.optionSlug ? `/${i.optionSlug}` : ''}`;
    return null;
}
function toItemBooking(i) {
    if (i.booking) {
        const b = i.booking;
        const date = localDateOf(b.startsAt, b.venue.timezone);
        return { id: b.id, kind: 'VENUE', status: b.status, totalMinor: b.totalMinor, currency: b.currency, period: b.period, label: bookingWhenLabel(date, null, b.period) };
    }
    if (i.vendorBooking) {
        const b = i.vendorBooking;
        const label = bookingWhenLabel(dateOnly(b.startDate), dateOnly(b.endDate), b.period);
        return { id: b.id, kind: 'VENDOR', status: b.status, totalMinor: b.totalMinor, currency: b.currency, period: b.period, label };
    }
    return null;
}
export function toPlanItem(i) {
    const pending = i.pendingPrice ? pendingPriceSchema.parse(i.pendingPrice) : null;
    const vendor = i.source === 'VENDOR_OPTION' ? storedVendorConfigSchema.parse(i.configuration) : null;
    const venue = i.source === 'VENUE' ? storedVenueConfigSchema.parse(i.configuration) : null;
    return {
        id: i.id,
        category: i.category,
        status: i.status,
        source: i.source,
        title: i.title,
        subtitle: i.subtitle,
        providerName: i.providerName,
        image: i.imageUrl ? { url: i.imageUrl, alt: i.imageAlt ?? i.title, credit: null } : null,
        href: itemHref(i),
        vendor: vendor
            ? {
                packageId: vendor.packageId,
                quantities: vendor.quantities,
                extras: vendor.extras.map((e) => ({ id: e.id, quantity: e.quantity })),
            }
            : null,
        venue: venue ? { schedule: venue.schedule } : null,
        price: {
            status: i.priceStatus,
            currency: i.priceCurrency,
            lines: priceLinesSchema.parse(i.priceLines),
            totalMinor: i.priceTotalMinor,
            pricedAt: isoOrNull(i.pricedAt),
            note: i.priceNote,
        },
        listingState: i.listingState,
        pendingPrice: pending
            ? { status: 'LISTED', currency: pending.currency, lines: pending.lines, totalMinor: pending.totalMinor, pricedAt: pending.pricedAt, note: pending.note }
            : null,
        notes: i.notes,
        booking: toItemBooking(i),
        details: i.details,
        location: i.location,
        addedBy: person(i.addedBy),
        version: i.version,
        createdAt: iso(i.createdAt),
        updatedAt: iso(i.updatedAt),
    };
}
// ── Schedule, tasks, ideas, guests ─────────────────────────────────────────────────────────
export function toScheduleEntry(e) {
    return {
        id: e.id,
        title: e.title,
        kind: e.kind,
        startsAt: iso(e.startsAt),
        endsAt: isoOrNull(e.endsAt),
        allDay: e.allDay,
        location: e.location,
        notes: e.notes,
        itemId: e.itemId,
        remindAt: isoOrNull(e.remindAt),
        version: e.version,
    };
}
export const TASK_INCLUDE = { assignee: PERSON };
/** With what the event already has, an open recommendation that is arranged shows as done, and by what. */
export function toTask(t, facts) {
    return {
        id: t.id,
        parentId: t.parentId,
        title: t.title,
        notes: t.notes,
        ...withCompletion(t, facts),
        priority: t.priority,
        dueDate: dateOnly(t.dueDate),
        remindAt: isoOrNull(t.remindAt),
        assignee: person(t.assignee),
        category: t.category,
        suggestedKey: t.suggestedKey,
        completedAt: isoOrNull(t.completedAt),
        version: t.version,
        createdAt: iso(t.createdAt),
    };
}
export const fileUrl = (workspaceId, fileId) => `/api/v1/workspaces/${workspaceId}/files/${fileId}`;
export const IDEA_INCLUDE = { author: PERSON };
export function toIdea(i) {
    return {
        id: i.id,
        kind: i.kind,
        title: i.title,
        note: i.note,
        imageUrl: i.kind === 'UPLOAD' && i.fileId ? fileUrl(i.workspaceId, i.fileId) : i.imageUrl,
        linkUrl: i.linkUrl,
        sourceHref: i.sourceHref,
        category: i.category,
        collectionId: i.collectionId,
        status: i.status,
        author: person(i.author),
        version: i.version,
        createdAt: iso(i.createdAt),
    };
}
export function toGuest(g) {
    return {
        id: g.id,
        name: g.name,
        email: g.email,
        phone: g.phone,
        group: g.group,
        invitationStatus: g.invitationStatus,
        rsvp: g.rsvp,
        plusOnes: g.plusOnes,
        dietary: g.dietary,
        notes: g.notes,
        version: g.version,
    };
}
// ── Suggestions, records, activity, notifications ──────────────────────────────────────────
export const FILE_META = { select: { id: true, workspaceId: true, name: true, mimeType: true, sizeBytes: true } };
export const toAttachment = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, sizeBytes: f.sizeBytes, url: fileUrl(f.workspaceId, f.id) });
export const SUGGESTION_INCLUDE = {
    author: PERSON,
    decidedBy: PERSON,
    attachments: { include: { file: FILE_META } },
    _count: { select: { comments: true } },
};
const subjectSchema = z.object({
    title: z.string(),
    subtitle: z.string().nullable(),
    image: z.object({ url: z.string(), alt: z.string(), credit: z.string().nullable() }).nullable(),
    href: z.string().nullable(),
    category: planCategorySchema.nullable(),
});
const storedSuggestionPriceSchema = z.object({
    status: z.enum(['LISTED', 'AWAITING', 'CUSTOM', 'BOOKED']),
    currency: z.string().nullable(),
    lines: priceLinesSchema,
    totalMinor: z.number().int().nullable(),
    pricedAt: z.string().nullable(),
    note: z.string().nullable(),
});
export function toSuggestion(s) {
    const subject = s.subject ? subjectSchema.parse(s.subject) : null;
    return {
        id: s.id,
        kind: s.kind,
        title: s.title,
        description: s.description,
        reason: s.reason,
        proposal: s.proposal ? suggestionProposalSchema.parse(s.proposal) : null,
        subject,
        price: s.price ? storedSuggestionPriceSchema.parse(s.price) : null,
        status: s.status,
        author: person(s.author),
        decidedBy: person(s.decidedBy),
        decidedAt: isoOrNull(s.decidedAt),
        decisionNote: s.decisionNote,
        appliedRef: s.appliedType && s.appliedId ? { type: s.appliedType, id: s.appliedId } : null,
        attachments: s.attachments.map((a) => toAttachment(a.file)),
        commentCount: s._count.comments,
        version: s.version,
        createdAt: iso(s.createdAt),
        updatedAt: iso(s.updatedAt),
    };
}
export const RECORD_INCLUDE = { file: FILE_META, createdBy: PERSON };
export function toRecord(r) {
    return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        note: r.note,
        date: dateOnly(r.date),
        file: r.file ? toAttachment(r.file) : null,
        itemId: r.itemId,
        bookingId: r.bookingId,
        system: r.system,
        createdBy: person(r.createdBy),
        createdAt: iso(r.createdAt),
    };
}
export const ACTIVITY_INCLUDE = { actor: PERSON };
export function toActivity(a) {
    return { id: a.id, actor: person(a.actor), action: a.action, summary: a.summary, createdAt: iso(a.createdAt) };
}
export function toNotification(n) {
    return {
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        href: n.href,
        workspaceId: n.workspaceId,
        readAt: isoOrNull(n.readAt),
        createdAt: iso(n.createdAt),
    };
}
//# sourceMappingURL=mapper.js.map