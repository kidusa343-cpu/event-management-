import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/lib/errors.js';
import { parseInput, toPage } from '../../src/lib/http.js';
import { slugify } from '../../src/modules/organizations/organization.service.js';

describe('http helpers', () => {
  it('toPage returns a cursor only when more rows exist', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(toPage(rows, 2)).toEqual({ items: [{ id: 'a' }, { id: 'b' }], nextCursor: 'b' });
    expect(toPage(rows, 3)).toEqual({ items: rows, nextCursor: null });
    expect(toPage([], 3)).toEqual({ items: [], nextCursor: null });
  });

  it('parseInput returns parsed data or throws a 400 AppError', () => {
    expect(parseInput(z.object({ n: z.coerce.number() }), { n: '5' })).toEqual({ n: 5 });
    try {
      parseInput(z.object({ n: z.number() }), {});
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).status).toBe(400);
      expect((e as AppError).details?.[0]?.path).toBe('n');
    }
  });
});

describe('ORG-01 slugify', () => {
  it('produces URL-safe slugs with a random suffix', () => {
    expect(slugify('Café Grand Hall!')).toMatch(/^cafe-grand-hall-[0-9a-f]{8}$/);
    expect(slugify('Café')).not.toBe(slugify('Café'));
  });

  it('falls back for names without latin characters', () => {
    expect(slugify('አዳራሽ')).toMatch(/^org-[0-9a-f]{8}$/);
  });

  it('caps length', () => {
    expect(slugify('a'.repeat(300)).length).toBeLessThanOrEqual(149);
  });
});
