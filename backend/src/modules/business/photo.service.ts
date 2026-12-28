import { createHash } from 'node:crypto';
import { LISTING_PHOTO_MIME_TYPES, MAX_PHOTO_BYTES, uuidSchema, type UploadedPhoto } from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { sniffMime } from '../workspaces/organize.service.js';
import type { BusinessActor } from './actor.js';

type Db = PrismaClient | Prisma.TransactionClient;

export interface StoredImage {
  url: string;
  alt: string;
  credit: string | null;
}

export const PHOTO_LIMITS = { photos: 400, bytes: 600 * 1024 * 1024 } as const;
const PHOTO_URL = /^\/photos\/([0-9a-f-]{36})$/;
const photoId = (url: string): string | null => {
  const id = PHOTO_URL.exec(url)?.[1];
  return id && uuidSchema.safeParse(id).success ? id : null;
};

/**
 * Photos a business uploads for its listings. The content is checked (not just the declared type),
 * and a listing can only ever show photos its own business uploaded or ones it already had.
 */
export class PhotoService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly limits: { photos: number; bytes: number } = PHOTO_LIMITS,
  ) {}

  async upload(a: BusinessActor, body: unknown, declaredType: string | undefined): Promise<UploadedPhoto> {
    const declared = (declaredType ?? '').split(';')[0]!.trim().toLowerCase();
    if (!(LISTING_PHOTO_MIME_TYPES as readonly string[]).includes(declared)) throw Errors.fileRejected('Upload a JPEG, PNG or WebP photo.');
    if (!Buffer.isBuffer(body) || body.length === 0) throw Errors.fileRejected('The photo is empty.');
    if (body.length > MAX_PHOTO_BYTES) throw Errors.fileRejected('Photos can be up to 5 MB.');
    if (sniffMime(body) !== declared) throw Errors.fileRejected('That file is not a photo we can read.');
    if (await this.full(a.organizationId, body.length)) {
      await this.pruneUnused(a.organizationId);
      if (await this.full(a.organizationId, body.length)) throw Errors.fileRejected('Your photo library is full. Remove photos you no longer use, then try again.');
    }
    const row = await this.prisma.listingPhoto.create({
      data: {
        organizationId: a.organizationId,
        uploadedById: a.userId,
        mimeType: declared,
        sizeBytes: body.length,
        sha256: createHash('sha256').update(body).digest('hex'),
        data: new Uint8Array(body),
      },
      select: { id: true, sizeBytes: true },
    });
    return { id: row.id, url: `/photos/${row.id}`, sizeBytes: row.sizeBytes };
  }

  private async full(organizationId: string, adding: number): Promise<boolean> {
    const used = await this.prisma.listingPhoto.aggregate({ where: { organizationId }, _count: { _all: true }, _sum: { sizeBytes: true } });
    return used._count._all >= this.limits.photos || (used._sum.sizeBytes ?? 0) + adding > this.limits.bytes;
  }

  /**
   * Deletes this business's photos that nothing shows any more: no listing, profile, customer plan or
   * saved idea. Photos from the last day are kept, since they may belong to a form still being filled in.
   */
  async pruneUnused(organizationId: string): Promise<number> {
    const before = new Date(this.clock().getTime() - 24 * 3_600_000);
    return this.prisma.$executeRaw(Prisma.sql`
      DELETE FROM listing_photos p
      WHERE p.organization_id = ${organizationId}::uuid AND p.created_at < ${before}
        AND NOT EXISTS (SELECT 1 FROM vendor_images i WHERE i.url = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM vendor_service_images i WHERE i.url = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM venue_images i WHERE i.url = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM organizations o WHERE o.cover_url = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM workspace_items w WHERE w.image_url = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.cover_image = '/photos/' || p.id)
        AND NOT EXISTS (SELECT 1 FROM workspace_ideas w WHERE w.image_url = '/photos/' || p.id)`);
  }

  async read(id: string) {
    const photo = await this.prisma.listingPhoto.findUnique({ where: { id }, select: { mimeType: true, sizeBytes: true, sha256: true, data: true } });
    if (!photo) throw Errors.notFound('Photo');
    return photo;
  }

  /** Turns the photos a form sent into rows, refusing anything this business may not show. */
  async resolve(db: Db, organizationId: string, current: readonly StoredImage[], wanted: readonly { url: string; alt: string }[], fallbackAlt: string): Promise<StoredImage[]> {
    const known = new Map(current.map((i) => [i.url, i]));
    const newIds = wanted.filter((p) => !known.has(p.url)).map((p) => photoId(p.url));
    if (newIds.includes(null)) throw Errors.validation([{ path: 'photos', message: 'Upload the photo first, then add it.' }]);
    const owned = newIds.length ? await db.listingPhoto.count({ where: { organizationId, id: { in: newIds as string[] } } }) : 0;
    if (owned !== newIds.length) throw Errors.validation([{ path: 'photos', message: 'One of these photos could not be found. Upload it again.' }]);
    return wanted.map((p, i) => ({ url: p.url, alt: p.alt || known.get(p.url)?.alt || `${fallbackAlt}, photo ${i + 1}`, credit: known.get(p.url)?.credit ?? null }));
  }
}
