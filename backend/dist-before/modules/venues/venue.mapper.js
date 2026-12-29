export const COVER_IMAGE = { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true, credit: true } };
export const VENUE_SUMMARY_SELECT = {
    id: true,
    slug: true,
    name: true,
    tagline: true,
    city: true,
    country: true,
    category: true,
    setting: true,
    maxCapacity: true,
    hourlyRateMinor: true,
    currency: true,
    featured: true,
    isDemo: true,
    images: COVER_IMAGE,
    _count: { select: { reviews: true } },
};
export const VENUE_REF_SELECT = {
    id: true,
    slug: true,
    name: true,
    city: true,
    country: true,
    isDemo: true,
    images: COVER_IMAGE,
};
const roundRating = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
export function toVenueSummary(v, ratingAverage) {
    return {
        id: v.id,
        slug: v.slug,
        name: v.name,
        tagline: v.tagline,
        city: v.city,
        country: v.country,
        category: v.category,
        setting: v.setting,
        coverImage: v.images[0] ?? null,
        maxCapacity: v.maxCapacity,
        hourlyRateMinor: v.hourlyRateMinor,
        currency: v.currency,
        ratingAverage: roundRating(ratingAverage),
        reviewCount: v._count.reviews,
        featured: v.featured,
        isDemo: v.isDemo,
    };
}
export function toVenueRef(v) {
    return { id: v.id, slug: v.slug, name: v.name, city: v.city, country: v.country, isDemo: v.isDemo, coverImage: v.images[0] ?? null };
}
export const VENUE_DETAIL_INCLUDE = {
    images: { orderBy: { position: 'asc' } },
    spaces: { orderBy: { position: 'asc' } },
    pricingRules: { orderBy: { startMinute: 'asc' } },
    fees: { orderBy: { position: 'asc' } },
    openingHours: { orderBy: [{ dayOfWeek: 'asc' }, { openMinute: 'asc' }] },
    reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
    _count: { select: { reviews: true } },
};
const num = (d) => (d === null ? null : d.toNumber());
export function toPricingRules(rows) {
    return rows.map((r) => ({ label: r.label, daysOfWeek: r.daysOfWeek, startMinute: r.startMinute, endMinute: r.endMinute, rateBasisPoints: r.rateBasisPoints }));
}
export function toFees(rows) {
    return rows.map((f) => f.kind === 'FIXED'
        ? { label: f.label, kind: 'FIXED', amountMinor: f.amountMinor ?? 0 }
        : { label: f.label, kind: 'PERCENT', basisPoints: f.basisPoints ?? 0 });
}
export function toPolicy(v) {
    return {
        slotStepMinutes: v.slotStepMinutes,
        minDurationMinutes: v.minDurationMinutes,
        maxDurationMinutes: v.maxDurationMinutes,
        leadTimeMinutes: v.leadTimeMinutes,
        horizonDays: v.horizonDays,
        bufferBeforeMinutes: v.bufferBeforeMinutes,
        bufferAfterMinutes: v.bufferAfterMinutes,
        maxGuests: v.maxCapacity,
    };
}
export function toPricing(v) {
    return {
        currency: v.currency,
        hourlyRateMinor: v.hourlyRateMinor,
        rules: toPricingRules(v.pricingRules),
        fees: toFees(v.fees),
        taxBasisPoints: v.taxBasisPoints,
        depositBasisPoints: v.depositBasisPoints,
    };
}
export function toVenueDetail(v, ratingAverage) {
    return {
        ...toVenueSummary({ ...v, images: v.images.slice(0, 1) }, ratingAverage),
        description: v.description,
        address: v.address,
        region: v.region,
        timezone: v.timezone,
        eventTypes: v.eventTypes,
        images: v.images.map((i) => ({ url: i.url, alt: i.alt, credit: i.credit })),
        spaces: v.spaces.map((s) => ({
            id: s.id,
            name: s.name,
            setting: s.setting,
            areaSqm: s.areaSqm.toNumber(),
            lengthM: num(s.lengthM),
            widthM: num(s.widthM),
            ceilingHeightM: num(s.ceilingHeightM),
            capacities: {
                standing: s.capacityStanding,
                banquet: s.capacityBanquet,
                theatre: s.capacityTheatre,
                classroom: s.capacityClassroom,
                cocktail: s.capacityCocktail,
            },
        })),
        facilities: v.facilities,
        accessibility: v.accessibility,
        parking: { available: v.parkingAvailable, spaces: v.parkingSpaces, details: v.parkingDetails },
        pricing: (() => {
            const p = toPricing(v);
            return { ...p, rules: p.rules.map((r) => ({ ...r, daysOfWeek: [...r.daysOfWeek] })) };
        })(),
        policy: toPolicy(v),
        openingHours: v.openingHours.map((o) => ({ dayOfWeek: o.dayOfWeek, openMinute: o.openMinute, closeMinute: o.closeMinute })),
        bookingConditions: v.bookingConditions,
        cancellationPolicy: v.cancellationPolicy,
        reviews: v.reviews.map((r) => ({
            id: r.id,
            authorName: r.authorName,
            rating: r.rating,
            title: r.title,
            body: r.body,
            eventType: r.eventType,
            createdAt: r.createdAt.toISOString(),
            isDemo: r.isDemo,
        })),
    };
}
//# sourceMappingURL=venue.mapper.js.map