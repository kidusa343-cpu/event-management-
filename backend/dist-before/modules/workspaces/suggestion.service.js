import { PLAN_CATEGORY_LABELS, SUGGESTION_KIND_LABELS, } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { Prisma } from '../../lib/prisma.js';
import { assertCan } from './access.js';
import { logActivity, notify, workspaceHref } from './journal.js';
import { PERSON, SUGGESTION_INCLUDE, iso, itemHref, toSuggestion } from './mapper.js';
import { samePrice } from './pricing.js';
const OPEN = ['PENDING', 'CHANGES_REQUESTED'];
export const MAX_OPEN_SUGGESTIONS_PER_AUTHOR = 50;
export class SuggestionService {
    prisma;
    plan;
    organize;
    clock;
    constructor(prisma, plan, organize, clock) {
        this.prisma = prisma;
        this.plan = plan;
        this.organize = organize;
        this.clock = clock;
    }
    /** What the proposal refers to and its exact listed price now — computed here, never sent by a client. */
    async resolve(workspaceId, proposal) {
        if (!proposal)
            return { subject: null, price: null };
        const now = this.clock().toISOString();
        switch (proposal.type) {
            case 'ADD_ITEM': {
                const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { currency: true } });
                const r = await this.plan.resolve(this.prisma, proposal.item, ws.currency);
                const d = r.data;
                const lines = (d.priceLines ?? []);
                return {
                    subject: {
                        title: d.title,
                        subtitle: d.providerName ?? d.subtitle ?? null,
                        image: d.imageUrl ? { url: d.imageUrl, alt: d.imageAlt ?? d.title, credit: null } : null,
                        href: itemHref({ source: d.source, listingSlug: d.listingSlug ?? null, optionSlug: d.optionSlug ?? null, listingState: 'AVAILABLE', vendorId: d.vendorId ?? null, venueId: d.venueId ?? null }),
                        category: d.category,
                    },
                    price: { status: d.priceStatus, currency: d.priceCurrency ?? null, lines, totalMinor: d.priceTotalMinor ?? null, note: d.priceNote ?? null, pricedAt: d.priceStatus === 'AWAITING' ? null : now },
                };
            }
            case 'SELECT_ITEM':
            case 'REMOVE_ITEM': {
                const item = await this.prisma.planItem.findFirst({ where: { id: proposal.itemId, workspaceId, deletedAt: null } });
                if (!item)
                    throw Errors.validation([{ path: 'proposal.itemId', message: 'That item is not in this plan.' }]);
                if (proposal.type === 'SELECT_ITEM' && item.status === 'SELECTED')
                    throw Errors.validation([{ path: 'proposal.itemId', message: 'That item is already chosen.' }]);
                return {
                    subject: {
                        title: item.title,
                        subtitle: item.providerName ?? item.subtitle,
                        image: item.imageUrl ? { url: item.imageUrl, alt: item.imageAlt ?? item.title, credit: null } : null,
                        href: itemHref(item),
                        category: item.category,
                    },
                    price: {
                        status: item.priceStatus,
                        currency: item.priceCurrency,
                        lines: item.priceLines,
                        totalMinor: item.priceTotalMinor,
                        note: item.priceNote,
                        pricedAt: item.pricedAt ? iso(item.pricedAt) : null,
                    },
                };
            }
            case 'IDEA': {
                const idea = await this.prisma.idea.findFirst({ where: { id: proposal.ideaId, workspaceId } });
                if (!idea)
                    throw Errors.validation([{ path: 'proposal.ideaId', message: 'That idea is not in this workspace.' }]);
                const image = idea.kind === 'UPLOAD' && idea.fileId ? `/api/v1/workspaces/${workspaceId}/files/${idea.fileId}` : idea.imageUrl;
                return { subject: { title: idea.title ?? 'Idea', subtitle: idea.note, image: image ? { url: image, alt: idea.title ?? 'Idea', credit: null } : null, href: idea.sourceHref, category: idea.category }, price: null };
            }
            case 'SCHEDULE_ENTRY':
                if (proposal.entry.itemId)
                    await this.assertItem(workspaceId, proposal.entry.itemId);
                return { subject: { title: proposal.entry.title, subtitle: new Date(proposal.entry.startsAt).toUTCString(), image: null, href: null, category: null }, price: null };
            case 'TASK':
                return { subject: { title: proposal.task.title, subtitle: proposal.task.dueDate ? `Due ${proposal.task.dueDate}` : null, image: null, href: null, category: proposal.task.category ?? null }, price: null };
            case 'BUDGET':
                return {
                    subject: { title: 'Budget', subtitle: null, image: null, href: null, category: null },
                    price: { status: 'CUSTOM', currency: proposal.currency, lines: [], totalMinor: proposal.budgetMinor, note: 'Proposed budget', pricedAt: null },
                };
        }
    }
    async assertItem(workspaceId, itemId) {
        if (!(await this.prisma.planItem.findFirst({ where: { id: itemId, workspaceId, deletedAt: null }, select: { id: true } }))) {
            throw Errors.validation([{ path: 'proposal', message: 'That item is not in this plan.' }]);
        }
    }
    async assertAttachments(workspaceId, ids) {
        if (!ids?.length)
            return;
        const n = await this.prisma.workspaceFile.count({ where: { id: { in: [...ids] }, workspaceId } });
        if (n !== new Set(ids).size)
            throw Errors.validation([{ path: 'attachmentIds', message: 'Attach files uploaded to this workspace.' }]);
    }
    async list(workspaceId, status) {
        const rows = await this.prisma.suggestion.findMany({
            where: { workspaceId, ...(status ? { status } : {}) },
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            take: 200,
            include: SUGGESTION_INCLUDE,
        });
        return rows.map(toSuggestion);
    }
    async detail(workspaceId, id) {
        const row = await this.prisma.suggestion.findFirst({
            where: { id, workspaceId },
            include: {
                ...SUGGESTION_INCLUDE,
                comments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 500, include: { author: PERSON } },
                events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 500, include: { actor: PERSON } },
            },
        });
        if (!row)
            throw Errors.notFound('Suggestion');
        return {
            ...toSuggestion(row),
            comments: row.comments.map((c) => ({ id: c.id, author: c.author, body: c.body, createdAt: iso(c.createdAt) })),
            history: row.events.map((e) => ({ id: e.id, kind: e.kind, actor: e.actor, note: e.note, createdAt: iso(e.createdAt) })),
        };
    }
    async create(access, input) {
        assertCan(access, 'suggestions:create');
        const open = await this.prisma.suggestion.count({ where: { workspaceId: access.workspaceId, authorId: access.userId, status: { in: OPEN } } });
        if (open >= MAX_OPEN_SUGGESTIONS_PER_AUTHOR)
            throw Errors.conflict('You have many open suggestions. Wait for decisions or withdraw some.');
        await this.assertAttachments(access.workspaceId, input.attachmentIds);
        const resolved = await this.resolve(access.workspaceId, input.proposal);
        const id = await this.prisma.$transaction(async (tx) => {
            const s = await tx.suggestion.create({
                data: {
                    workspaceId: access.workspaceId,
                    kind: input.kind,
                    title: input.title,
                    description: input.description ?? null,
                    reason: input.reason ?? null,
                    proposal: input.proposal ? input.proposal : Prisma.DbNull,
                    subject: resolved.subject ? resolved.subject : Prisma.DbNull,
                    price: resolved.price ? resolved.price : Prisma.DbNull,
                    authorId: access.userId,
                    attachments: { create: [...new Set(input.attachmentIds ?? [])].map((fileId) => ({ fileId })) },
                    events: { create: { kind: 'CREATED', actorId: access.userId } },
                },
                select: { id: true },
            });
            await logActivity(tx, access.workspaceId, access.userId, 'suggestion.created', `Suggested ${SUGGESTION_KIND_LABELS[input.kind].toLowerCase()}: ${input.title}`);
            await notify(tx, [access.ownerId], access.userId, {
                kind: 'SUGGESTION',
                title: `New suggestion: ${input.title}`,
                body: input.reason ?? null,
                href: workspaceHref(access.workspaceId, `people?suggestion=${s.id}`),
                workspaceId: access.workspaceId,
            });
            return s.id;
        });
        return this.detail(access.workspaceId, id);
    }
    async own(access, id) {
        const s = await this.prisma.suggestion.findFirst({ where: { id, workspaceId: access.workspaceId } });
        if (!s)
            throw Errors.notFound('Suggestion');
        if (s.authorId !== access.userId)
            throw Errors.forbidden();
        if (!OPEN.includes(s.status))
            throw Errors.invalidTransition('This suggestion has already been decided.');
        return s;
    }
    async revise(access, id, input) {
        assertCan(access, 'suggestions:create');
        await this.own(access, id);
        const resolved = input.proposal !== undefined ? await this.resolve(access.workspaceId, input.proposal) : null;
        await this.prisma.$transaction(async (tx) => {
            const data = { status: 'PENDING', version: { increment: 1 } };
            if (input.title !== undefined)
                data.title = input.title;
            if (input.description !== undefined)
                data.description = input.description;
            if (input.reason !== undefined)
                data.reason = input.reason;
            if (resolved) {
                data.proposal = input.proposal ? input.proposal : Prisma.DbNull;
                data.subject = resolved.subject ? resolved.subject : Prisma.DbNull;
                data.price = resolved.price ? resolved.price : Prisma.DbNull;
            }
            const { count } = await tx.suggestion.updateMany({ where: { id, version: input.version, status: { in: OPEN } }, data });
            if (count === 0)
                throw Errors.versionConflict('This suggestion');
            await tx.suggestionEvent.create({ data: { suggestionId: id, kind: 'REVISED', actorId: access.userId } });
            await notify(tx, [access.ownerId], access.userId, { kind: 'SUGGESTION', title: `Suggestion updated: ${input.title ?? 'a suggestion'}`, href: workspaceHref(access.workspaceId, `people?suggestion=${id}`), workspaceId: access.workspaceId });
        });
        return this.detail(access.workspaceId, id);
    }
    async withdraw(access, id, version) {
        const s = await this.own(access, id);
        await this.prisma.$transaction(async (tx) => {
            const { count } = await tx.suggestion.updateMany({ where: { id, version, status: { in: OPEN } }, data: { status: 'WITHDRAWN', version: { increment: 1 } } });
            if (count === 0)
                throw Errors.versionConflict('This suggestion');
            await tx.suggestionEvent.create({ data: { suggestionId: id, kind: 'WITHDRAWN', actorId: access.userId } });
            await logActivity(tx, access.workspaceId, access.userId, 'suggestion.withdrawn', `Withdrew the suggestion “${s.title}”`);
        });
        return this.detail(access.workspaceId, id);
    }
    async comment(access, id, body) {
        assertCan(access, 'comments:create');
        const s = await this.prisma.suggestion.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { title: true, authorId: true } });
        if (!s)
            throw Errors.notFound('Suggestion');
        if ((await this.prisma.suggestionComment.count({ where: { suggestionId: id } })) >= 500)
            throw Errors.conflict('This discussion is full.');
        await this.prisma.$transaction(async (tx) => {
            await tx.suggestionComment.create({ data: { suggestionId: id, authorId: access.userId, body } });
            const commenters = (await tx.suggestionComment.findMany({ where: { suggestionId: id }, select: { authorId: true }, distinct: ['authorId'] })).map((c) => c.authorId);
            const recipients = [access.ownerId, s.authorId, ...commenters].filter((u) => u !== null);
            await notify(tx, recipients, access.userId, {
                kind: 'COMMENT',
                title: `New comment on “${s.title}”`,
                body: body.slice(0, 200),
                href: workspaceHref(access.workspaceId, `people?suggestion=${id}`),
                workspaceId: access.workspaceId,
            });
        });
        return this.detail(access.workspaceId, id);
    }
    /**
     * The owner's decision — the only way a suggestion enters the official plan. Approval applies the
     * proposal in the same transaction as the decision; it never books or pays for anything. If a
     * listing's price moved since it was suggested, approval stops with PRICE_CHANGED and the
     * suggestion shows the new price for the owner to review.
     */
    async decide(access, id, decision, note, version) {
        assertCan(access, 'suggestions:decide');
        const s = await this.prisma.suggestion.findFirst({ where: { id, workspaceId: access.workspaceId } });
        if (!s)
            throw Errors.notFound('Suggestion');
        if (!OPEN.includes(s.status))
            throw Errors.invalidTransition('This suggestion has already been decided.');
        if (s.version !== version)
            throw Errors.versionConflict('This suggestion');
        const proposal = s.proposal;
        if (decision === 'APPROVE' && proposal?.type === 'ADD_ITEM') {
            const fresh = await this.resolve(access.workspaceId, proposal);
            const before = s.price;
            if (before && fresh.price && !samePrice(before, fresh.price)) {
                await this.prisma.suggestion.updateMany({
                    where: { id, version },
                    data: { price: fresh.price, subject: fresh.subject, version: { increment: 1 } },
                });
                throw Errors.priceChanged();
            }
        }
        const status = { APPROVE: 'APPROVED', DECLINE: 'DECLINED', REQUEST_CHANGES: 'CHANGES_REQUESTED' };
        await this.prisma.$transaction(async (tx) => {
            const { count } = await tx.suggestion.updateMany({
                where: { id, version, status: { in: OPEN } },
                data: { status: status[decision], decidedById: access.userId, decidedAt: this.clock(), decisionNote: note, version: { increment: 1 } },
            });
            if (count === 0)
                throw Errors.versionConflict('This suggestion');
            let applied = null;
            if (decision === 'APPROVE' && proposal)
                applied = await this.apply(tx, access, proposal, s.authorId);
            if (applied)
                await tx.suggestion.update({ where: { id }, data: { appliedType: applied.type, appliedId: applied.id } });
            await tx.suggestionEvent.create({ data: { suggestionId: id, kind: status[decision], actorId: access.userId, note } });
            const verb = { APPROVE: 'Approved', DECLINE: 'Declined', REQUEST_CHANGES: 'Asked for changes to' }[decision];
            await logActivity(tx, access.workspaceId, access.userId, `suggestion.${status[decision].toLowerCase()}`, `${verb} the suggestion “${s.title}”`);
            if (s.authorId) {
                await notify(tx, [s.authorId], access.userId, {
                    kind: 'DECISION',
                    title: `${verb} your suggestion “${s.title}”`,
                    body: note,
                    href: workspaceHref(access.workspaceId, `people?suggestion=${id}`),
                    workspaceId: access.workspaceId,
                });
            }
        });
        return this.detail(access.workspaceId, id);
    }
    async apply(tx, access, p, authorId) {
        switch (p.type) {
            case 'ADD_ITEM': {
                const ws = await tx.workspace.findUniqueOrThrow({ where: { id: access.workspaceId }, select: { currency: true } });
                const r = await this.plan.resolve(tx, p.item, ws.currency);
                const item = await tx.planItem.create({
                    // The item lands exactly as proposed (saved or chosen) — what the owner was shown is what is applied.
                    data: { ...r.data, workspaceId: access.workspaceId, status: p.item.status, notes: p.item.notes ?? null, addedById: authorId },
                    select: { id: true, title: true, category: true },
                });
                const chosen = p.item.status === 'SELECTED';
                await logActivity(tx, access.workspaceId, access.userId, chosen ? 'item.selected' : 'item.saved', `${chosen ? 'Chose' : 'Saved'} ${item.title} in ${PLAN_CATEGORY_LABELS[item.category]}`);
                return { type: 'PLAN_ITEM', id: item.id };
            }
            case 'SELECT_ITEM': {
                const item = await tx.planItem.findFirst({ where: { id: p.itemId, workspaceId: access.workspaceId, deletedAt: null }, select: { id: true, listingState: true } });
                if (!item)
                    throw Errors.invalidTransition('The suggested item was removed from the plan.');
                if (item.listingState === 'UNAVAILABLE')
                    throw Errors.invalidTransition('The suggested listing is no longer available.');
                await tx.planItem.update({ where: { id: item.id }, data: { status: 'SELECTED', version: { increment: 1 } } });
                return { type: 'PLAN_ITEM', id: item.id };
            }
            case 'REMOVE_ITEM': {
                const item = await tx.planItem.findFirst({ where: { id: p.itemId, workspaceId: access.workspaceId, deletedAt: null }, select: { id: true, priceStatus: true } });
                if (!item)
                    throw Errors.invalidTransition('That item was already removed.');
                if (item.priceStatus === 'BOOKED')
                    throw Errors.invalidTransition('A booked item cannot be removed from the plan.');
                await tx.planItem.update({ where: { id: item.id }, data: { deletedAt: this.clock(), version: { increment: 1 } } });
                return { type: 'PLAN_ITEM', id: item.id };
            }
            case 'SCHEDULE_ENTRY': {
                const entry = await this.organize.addScheduleEntry(tx, access, p.entry, authorId ?? access.userId);
                return { type: 'SCHEDULE_ENTRY', id: entry.id };
            }
            case 'TASK': {
                const task = await this.organize.addTask(tx, access, p.task, { system: true });
                return { type: 'TASK', id: task.id };
            }
            case 'BUDGET': {
                await tx.workspace.update({ where: { id: access.workspaceId }, data: { budgetMinor: p.budgetMinor, currency: p.currency, version: { increment: 1 } } });
                return { type: 'WORKSPACE', id: access.workspaceId };
            }
            case 'IDEA': {
                const idea = await tx.idea.findFirst({ where: { id: p.ideaId, workspaceId: access.workspaceId }, select: { id: true } });
                if (!idea)
                    throw Errors.invalidTransition('That idea was removed.');
                await tx.idea.update({ where: { id: idea.id }, data: { status: 'SELECTED', version: { increment: 1 } } });
                return { type: 'IDEA', id: idea.id };
            }
        }
    }
}
//# sourceMappingURL=suggestion.service.js.map