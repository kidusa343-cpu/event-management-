import { Errors } from '../../lib/errors.js';
import { auditBusiness } from './actor.js';
export const PROFILE_SELECT = { id: true, name: true, about: true, city: true, country: true, contactEmail: true, contactPhone: true, website: true, coverUrl: true, createdAt: true };
/** Enough for a customer to know who they are booking, and how to reach them afterwards. */
export const profileComplete = (p) => p.about.trim() !== '' && p.city.trim() !== '' && (p.contactEmail !== null || p.contactPhone !== null);
export class ProfileService {
    prisma;
    photos;
    constructor(prisma, photos) {
        this.prisma = prisma;
        this.photos = photos;
    }
    async get(organizationId, myRole) {
        const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: PROFILE_SELECT });
        if (!org)
            throw Errors.notFound('Business');
        return { ...org, createdAt: org.createdAt.toISOString(), myRole };
    }
    async update(a, myRole, input) {
        await this.prisma.$transaction(async (tx) => {
            const current = await tx.organization.findUniqueOrThrow({ where: { id: a.organizationId }, select: { coverUrl: true } });
            if (input.coverUrl)
                await this.photos.resolve(tx, a.organizationId, current.coverUrl ? [{ url: current.coverUrl, alt: '', credit: null }] : [], [{ url: input.coverUrl, alt: '' }], 'Cover');
            const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
            await tx.organization.update({ where: { id: a.organizationId }, data });
            await auditBusiness(tx, a, 'business.profile_updated', 'organization', a.organizationId, { fields: Object.keys(data) });
        });
        return this.get(a.organizationId, myRole);
    }
}
//# sourceMappingURL=profile.service.js.map