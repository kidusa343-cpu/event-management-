import { Router } from 'express';
import { putSelectionRequestSchema, venueIdParamsSchema } from '@event-platform/shared';
import { Errors, prismaErrorCode } from '../../lib/errors.js';
import { parseInput, sendData } from '../../lib/http.js';
import { requireAuth } from '../../middleware/authorize.js';
import { VENUE_REF_SELECT, toVenueRef } from '../venues/venue.mapper.js';
const SELECT = { list: true, createdAt: true, venue: { select: VENUE_REF_SELECT } };
/** "Maybe" / "My Choices" saved venues. A saved venue never reserves anything. */
export function selectionRouter(prisma) {
    const router = Router();
    router.use(requireAuth);
    const toDto = (s) => ({
        list: s.list,
        createdAt: s.createdAt.toISOString(),
        venue: toVenueRef(s.venue),
    });
    router.get('/', async (req, res) => {
        const rows = await prisma.selection.findMany({
            where: { userId: req.auth.user.id },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 500,
            select: SELECT,
        });
        sendData(res, 200, rows.map(toDto));
    });
    router.put('/:venueId', async (req, res) => {
        const { venueId } = parseInput(venueIdParamsSchema, req.params);
        const { list } = parseInput(putSelectionRequestSchema, req.body);
        const userId = req.auth.user.id;
        const venue = await prisma.venue.findFirst({ where: { id: venueId, status: 'PUBLISHED' }, select: { id: true } });
        if (!venue)
            throw Errors.notFound('Venue');
        const upsert = () => prisma.selection.upsert({
            where: { userId_venueId: { userId, venueId } },
            create: { userId, venueId, list },
            update: { list },
            select: SELECT,
        });
        let row;
        try {
            row = await upsert();
        }
        catch (error) {
            if (prismaErrorCode(error) !== 'P2002')
                throw error;
            row = await upsert(); // lost a concurrent insert race: the row now exists, update it
        }
        sendData(res, 200, toDto(row));
    });
    router.delete('/:venueId', async (req, res) => {
        const { venueId } = parseInput(venueIdParamsSchema, req.params);
        const { count } = await prisma.selection.deleteMany({ where: { userId: req.auth.user.id, venueId } });
        if (count === 0)
            throw Errors.notFound('Selection');
        res.status(204).end();
    });
    return router;
}
//# sourceMappingURL=selection.routes.js.map