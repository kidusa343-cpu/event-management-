import { hashPassword, verifyPassword } from '../lib/password.js';
import { addDays, localDateOf } from '@event-platform/shared';
import { refreshVendorStats } from '../modules/vendors/vendor-stats.js';
import { DEMO_VENDORS, optionSlug } from './demo-vendors.js';
import { DEMO_VENUES } from './demo-venues.js';
import { seedVendorAccount } from './vendor-account.js';
export const DEMO_ORG_SLUG = 'demo-venue-collection';
export const DEMO_VENDOR_ORG_SLUG = 'demo-vendor-collection';
export const DEV_ADMIN_DISPLAY_NAME = 'Development Admin (dev-only test account)';
export const PHOTO_CREDIT = 'Photo via Unsplash (Unsplash License)';
const minute = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m; // allows "26:00" (= 02:00 next day) for opening hours past midnight
};
/**
 * Idempotent development seed: the dev-only admin account, demo venue-operator and vendor
 * organizations, and the demonstration venue and vendor catalogues. Safe to run repeatedly.
 */
export async function runSeed(prisma, config) {
    const existing = await prisma.user.findUnique({ where: { email: config.adminEmail } });
    // Re-hash only when the .env password changed, so repeated runs don't churn the hash.
    const passwordMatches = existing ? await verifyPassword(existing.passwordHash, config.adminPassword) : false;
    const passwordHash = passwordMatches ? existing.passwordHash : await hashPassword(config.adminPassword);
    const admin = await prisma.user.upsert({
        where: { email: config.adminEmail },
        create: {
            email: config.adminEmail,
            displayName: DEV_ADMIN_DISPLAY_NAME,
            passwordHash,
            emailVerifiedAt: new Date(),
            platformRole: 'ADMIN',
        },
        update: {
            displayName: DEV_ADMIN_DISPLAY_NAME,
            passwordHash,
            platformRole: 'ADMIN',
            status: 'ACTIVE',
            failedLoginCount: 0,
            lockedUntil: null,
            emailVerifiedAt: existing?.emailVerifiedAt ?? new Date(),
        },
    });
    if (existing && !passwordMatches) {
        // Credential rotated: invalidate any sessions created with the old password.
        await prisma.session.deleteMany({ where: { userId: admin.id } });
    }
    const org = await prisma.organization.upsert({
        where: { slug: DEMO_ORG_SLUG },
        create: { slug: DEMO_ORG_SLUG, name: VENUE_ORG_NAME, kind: 'VENUE_OPERATOR' },
        update: { name: VENUE_ORG_NAME },
    });
    await prisma.membership.upsert({
        where: { organizationId_userId: { organizationId: org.id, userId: admin.id } },
        create: { organizationId: org.id, userId: admin.id, role: 'OWNER' },
        update: { role: 'OWNER' },
    });
    const kept = [];
    const isVenueWork = await ownersWork(prisma, org.id);
    for (const v of DEMO_VENUES)
        if (!(await upsertVenue(prisma, org.id, v, isVenueWork)))
            kept.push(v.name);
    const venues = DEMO_VENUES.length - kept.length;
    const vendorOrg = await prisma.organization.upsert({
        where: { slug: DEMO_VENDOR_ORG_SLUG },
        create: { slug: DEMO_VENDOR_ORG_SLUG, name: VENDOR_ORG_NAME, kind: 'VENDOR' },
        update: { name: VENDOR_ORG_NAME },
    });
    await prisma.membership.upsert({
        where: { organizationId_userId: { organizationId: vendorOrg.id, userId: admin.id } },
        create: { organizationId: vendorOrg.id, userId: admin.id, role: 'OWNER' },
        update: { role: 'OWNER' },
    });
    const isVendorWork = await ownersWork(prisma, vendorOrg.id);
    const today = localDateOf(new Date(), 'Africa/Addis_Ababa');
    for (const [i, v] of DEMO_VENDORS.entries()) {
        const optionBlackouts = v.services.map((_, j) => demoOptionBlackouts(today, i, j, v.services.length));
        if (!(await upsertVendor(prisma, vendorOrg.id, v, demoBlackouts(today, i), optionBlackouts, isVendorWork)))
            kept.push(v.name);
    }
    const vendors = DEMO_VENDORS.length - (kept.length - (DEMO_VENUES.length - venues));
    const vendorAccount = config.vendor ? await seedVendorAccount(prisma, config.vendor) : null;
    await prisma.auditLog.create({
        data: { action: 'seed.applied', actorUserId: admin.id, organizationId: org.id, targetType: 'seed', metadata: { venues, vendors, kept } },
    });
    return {
        adminEmail: admin.email,
        adminCreated: !existing,
        passwordUpdated: !!existing && !passwordMatches,
        venues,
        vendors,
        kept,
        vendorAccount,
    };
}
/**
 * Which sample listings their owner has changed, or deleted, on the vendor website: the audit log knows.
 * A re-seed refreshes sample data; it never undoes somebody's work.
 */
async function ownersWork(prisma, organizationId) {
    const entries = await prisma.auditLog.findMany({
        where: { organizationId, OR: [{ action: { startsWith: 'listing.' } }, { action: { startsWith: 'option.' } }] },
        select: { action: true, targetType: true, targetId: true, metadata: true },
    });
    const changed = new Set();
    const deleted = new Set();
    for (const { action, targetType, targetId, metadata } of entries) {
        const about = (metadata ?? {});
        const listing = targetType === 'listing' ? targetId : about.listingId;
        if (listing)
            changed.add(listing);
        if (action === 'listing.deleted' && about.slug)
            deleted.add(about.slug);
    }
    return (slug, id) => (id ? changed.has(id) : deleted.has(slug));
}
/** False when the venue was left alone because it is its owner's work by now. */
async function upsertVenue(prisma, organizationId, v, isOwnersWork) {
    const current = await prisma.venue.findUnique({ where: { slug: v.slug }, select: { id: true, isDemo: true } });
    if (current && !current.isDemo) {
        throw new Error(`Refusing to overwrite non-demo venue with slug "${v.slug}"`);
    }
    if (isOwnersWork(v.slug, current?.id))
        return false;
    const scalars = {
        name: v.name,
        tagline: v.tagline,
        description: v.description,
        category: v.category,
        setting: v.setting,
        status: 'PUBLISHED',
        isDemo: true,
        featured: v.featured,
        address: v.address,
        city: v.city,
        region: v.region,
        country: v.country,
        timezone: v.timezone,
        currency: v.currency,
        hourlyRateMinor: v.hourlyRateMinor,
        taxBasisPoints: v.taxBasisPoints,
        depositBasisPoints: v.depositBasisPoints,
        maxCapacity: v.maxCapacity,
        eventTypes: v.eventTypes,
        facilities: v.facilities,
        accessibility: v.accessibility,
        parkingAvailable: v.parking.available,
        parkingSpaces: v.parking.spaces ?? null,
        parkingDetails: v.parking.details,
        bookingConditions: v.bookingConditions,
        cancellationPolicy: v.cancellationPolicy,
        slotStepMinutes: v.slotStepMinutes,
        minDurationMinutes: v.minDurationMinutes,
        maxDurationMinutes: v.maxDurationMinutes,
        leadTimeMinutes: v.leadTimeMinutes,
        horizonDays: 540,
        bufferBeforeMinutes: v.bufferBeforeMinutes,
        bufferAfterMinutes: v.bufferAfterMinutes,
    };
    const children = {
        images: {
            create: v.images.map((alt, i) => ({ url: `/venues/${v.slug}/${i + 1}.jpg`, alt, credit: PHOTO_CREDIT, position: i })),
        },
        spaces: {
            create: v.spaces.map((s, i) => ({
                name: s.name,
                setting: s.setting,
                areaSqm: s.areaSqm,
                lengthM: s.lengthM ?? null,
                widthM: s.widthM ?? null,
                ceilingHeightM: s.ceilingHeightM ?? null,
                capacityStanding: s.standing ?? null,
                capacityBanquet: s.banquet ?? null,
                capacityTheatre: s.theatre ?? null,
                capacityClassroom: s.classroom ?? null,
                capacityCocktail: s.cocktail ?? null,
                position: i,
            })),
        },
        pricingRules: {
            create: v.rules.map((r) => ({
                label: r.label,
                daysOfWeek: r.days,
                startMinute: minute(r.from),
                endMinute: minute(r.to),
                rateBasisPoints: r.rateBasisPoints,
            })),
        },
        fees: {
            create: v.fees.map((f, i) => 'fixedMinor' in f
                ? { label: f.label, kind: 'FIXED', amountMinor: f.fixedMinor, position: i }
                : { label: f.label, kind: 'PERCENT', basisPoints: f.basisPoints, position: i }),
        },
        openingHours: {
            create: v.hours.flatMap((h) => h.days.map((d) => ({ dayOfWeek: d, openMinute: minute(h.open), closeMinute: minute(h.close) }))),
        },
        reviews: {
            create: v.reviews.map((r) => ({ authorName: r.author, rating: r.rating, title: r.title, body: r.body, eventType: r.eventType ?? null, isDemo: true })),
        },
    };
    await prisma.$transaction(async (tx) => {
        if (!current) {
            await tx.venue.create({ data: { slug: v.slug, organizationId, ...scalars, ...children } });
            return;
        }
        // Replace descriptive children; confirmed bookings, requests and selections are left untouched.
        const where = { venueId: current.id };
        await tx.venueImage.deleteMany({ where });
        await tx.venueSpace.deleteMany({ where });
        await tx.venuePricingRule.deleteMany({ where });
        await tx.venueFee.deleteMany({ where });
        await tx.venueOpeningHour.deleteMany({ where });
        await tx.venueReview.deleteMany({ where: { venueId: current.id, isDemo: true } });
        await tx.venue.update({ where: { id: current.id }, data: { organizationId, ...scalars, ...children } });
    });
    return true;
}
/**
 * Simulated booked dates for a demo vendor: six distinct dates 8–90 days after the seed day, spread
 * differently per vendor so availability filters have something to show. Deterministic for a day.
 */
export function demoBlackouts(today, index) {
    const offsets = new Set();
    for (let k = 0; offsets.size < 6; k += 1)
        offsets.add(8 + ((index * 13 + k * 17) % 83));
    return [...offsets].sort((a, b) => a - b).map((d) => addDays(today, d));
}
/**
 * Simulated dates on which one option (a vehicle, a room type…) is already taken while the vendor
 * still trades: three dates 5–60 days ahead for every option but the last, so one option stays free.
 */
export function demoOptionBlackouts(today, vendorIndex, optionIndex, optionCount) {
    if (optionIndex >= optionCount - 1)
        return [];
    const offsets = new Set();
    for (let k = 0; offsets.size < 3; k += 1)
        offsets.add(5 + ((vendorIndex * 7 + optionIndex * 11 + k * 19) % 56));
    return [...offsets].sort((a, b) => a - b).map((d) => addDays(today, d));
}
/** Names shown to the organizations' members (the seeded listings stay flagged `isDemo` internally). */
const VENUE_ORG_NAME = 'Venue Collection';
const VENDOR_ORG_NAME = 'Vendor Collection';
/** Reasons on the seed's own blocked dates: a re-seed replaces only these, never a supplier's. */
const SEED_VENDOR_BLOCK = 'Not available';
const SEED_OPTION_BLOCK = 'Not available for this option';
/** Earlier seed versions' wording, replaced like the current one. */
const LEGACY_SEED_BLOCKS = ['Booked (simulated)', 'Out on another job (simulated)'];
/** False when the listing was left alone because it is its owner's work by now. */
async function upsertVendor(prisma, organizationId, v, blackouts, optionBlackouts, isOwnersWork) {
    const current = await prisma.vendor.findUnique({ where: { slug: v.slug }, select: { id: true, isDemo: true } });
    if (current && !current.isDemo) {
        throw new Error(`Refusing to overwrite non-demo vendor with slug "${v.slug}"`);
    }
    if (isOwnersWork(v.slug, current?.id))
        return false;
    const image = (n) => ({ url: `/vendors/${v.slug}/${n}.jpg`, alt: v.images[n - 1] });
    const scalars = {
        name: v.name,
        tagline: v.tagline,
        description: v.description,
        category: v.category,
        status: 'PUBLISHED',
        verification: 'UNVERIFIED', // demo listings are never verified
        verifiedAt: null,
        isDemo: true,
        featured: v.featured,
        city: v.city,
        region: v.region,
        country: 'Ethiopia',
        timezone: 'Africa/Addis_Ababa',
        currency: 'ETB',
        serviceAreas: v.serviceAreas,
        tags: v.tags,
        features: v.features,
        policies: v.policies,
        cancellationPolicy: v.cancellationPolicy,
        maxCapacity: v.maxCapacity,
        workingDays: v.workingDays,
        leadTimeDays: v.leadTimeDays,
    };
    const children = {
        images: { create: v.images.map((_, i) => ({ ...image(i + 1), credit: PHOTO_CREDIT, position: i })) },
        services: {
            create: v.services.map((s, i) => ({
                slug: optionSlug(s),
                name: s.name,
                subtitle: s.subtitle ?? '',
                description: s.description,
                pricingModel: s.pricingModel,
                capacity: s.capacity ?? null,
                features: s.features ?? [],
                images: {
                    create: s.gallery
                        ? s.gallery.map((p, j) => ({ url: `/vendors/${v.slug}/options/${optionSlug(s)}/${j + 1}.jpg`, alt: p.alt, credit: p.credit, position: j }))
                        : (s.photos ?? []).map((n, j) => ({ ...image(n), credit: PHOTO_CREDIT, position: j })),
                },
                blackouts: { create: (optionBlackouts[i] ?? []).map((d) => ({ date: new Date(`${d}T00:00:00Z`), reason: SEED_OPTION_BLOCK })) },
                specs: s.specs.map(([label, value]) => ({ label, value })),
                position: i,
                packages: {
                    create: s.packages.map((p, j) => ({
                        name: p.name,
                        description: p.description ?? '',
                        priceMinor: p.priceMinor,
                        unit: p.unit,
                        capacity: p.capacity ?? null,
                        minQuantity: p.min ?? 1,
                        maxQuantity: p.max ?? null,
                        includes: p.includes,
                        position: j,
                    })),
                },
                extras: {
                    create: (s.extras ?? []).map((e, j) => ({
                        name: e.name,
                        description: e.description ?? '',
                        priceMinor: e.priceMinor,
                        unit: e.unit,
                        maxQuantity: e.max ?? null,
                        position: j,
                    })),
                },
            })),
        },
        reviews: {
            create: v.reviews.map((r, i) => ({
                authorName: r.author,
                rating: r.rating,
                title: r.title,
                body: r.body,
                eventType: r.eventType ?? null,
                isDemo: true,
                createdAt: new Date(Date.UTC(2026, 9, 1 + i * 9)),
            })),
        },
        blackouts: { create: blackouts.map((d) => ({ date: new Date(`${d}T00:00:00Z`), reason: SEED_VENDOR_BLOCK })) },
    };
    await prisma.$transaction(async (tx) => {
        let id = current?.id;
        if (!id) {
            id = (await tx.vendor.create({ data: { slug: v.slug, organizationId, ...scalars, ...children }, select: { id: true } })).id;
        }
        else {
            // Replace the descriptive children. Options are updated in place (matched by slug) so their
            // bookings, supplier-set periods and supplier-blocked dates survive a re-seed; only the seed's
            // own blocked dates and demo reviews are replaced.
            const where = { vendorId: id };
            await tx.vendorImage.deleteMany({ where });
            await tx.vendorBlackout.deleteMany({ where: { vendorId: id, reason: { in: [SEED_VENDOR_BLOCK, ...LEGACY_SEED_BLOCKS] } } });
            const vendorTaken = new Set((await tx.vendorBlackout.findMany({ where, select: { date: true } })).map((b) => b.date.getTime()));
            await tx.vendorReview.deleteMany({ where: { vendorId: id, isDemo: true } });
            const { services, blackouts: vendorBlocks, ...rest } = children;
            const existing = await tx.vendorService.findMany({ where, select: { id: true, slug: true, _count: { select: { bookings: true } } } });
            const wanted = new Set(services.create.map((c) => c.slug));
            for (const old of existing) {
                if (wanted.has(old.slug))
                    continue;
                if (old._count.bookings > 0)
                    throw new Error(`Option "${v.slug}/${old.slug}" has bookings and cannot be removed by the seed`);
                await tx.vendorService.delete({ where: { id: old.id } });
            }
            // Free the positions first so reordering never collides with the unique (vendor, position).
            await tx.vendorService.updateMany({ where, data: { position: { increment: 10_000 } } });
            await tx.vendor.update({
                where: { id },
                data: { organizationId, ...scalars, ...rest, blackouts: { create: vendorBlocks.create.filter((b) => !vendorTaken.has(b.date.getTime())) } },
            });
            for (const { blackouts, images, packages, extras, ...option } of services.create) {
                const found = existing.find((e) => e.slug === option.slug);
                if (!found) {
                    await tx.vendorService.create({ data: { vendorId: id, ...option, images, packages, extras, blackouts } });
                    continue;
                }
                const own = { serviceId: found.id };
                await tx.vendorServiceImage.deleteMany({ where: own });
                await tx.vendorPackage.deleteMany({ where: own });
                await tx.vendorExtra.deleteMany({ where: own });
                await tx.vendorServiceBlackout.deleteMany({ where: { ...own, reason: { in: [SEED_OPTION_BLOCK, ...LEGACY_SEED_BLOCKS] } } });
                const taken = new Set((await tx.vendorServiceBlackout.findMany({ where: own, select: { date: true } })).map((b) => b.date.getTime()));
                await tx.vendorService.update({
                    where: { id: found.id },
                    data: { ...option, images, packages, extras, blackouts: { create: blackouts.create.filter((b) => !taken.has(b.date.getTime())) } },
                });
            }
        }
        await refreshVendorStats(tx, id);
    });
    return true;
}
//# sourceMappingURL=run-seed.js.map