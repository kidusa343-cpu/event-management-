import { z } from 'zod';
import type { Prisma } from '../../lib/prisma.js';

/** Part of a booking's `configuration`: the words the customer agreed to, next to the price they agreed to. */
const agreedSchema = z.object({ optionName: z.string().min(1), optionSubtitle: z.string().default(''), includes: z.array(z.string()).default([]) });

export const agreedOption = (option: { name: string; subtitle: string }, chosen: { includes: string[] }) => ({ optionName: option.name, optionSubtitle: option.subtitle, includes: chosen.includes });

export interface BookedOption {
  name: string;
  subtitle: string;
  /** What the price included when it was booked; empty for bookings made before this was kept. */
  includes: string[];
}

/**
 * The option as it was booked. A vendor may rename it or change what a package includes later on; a
 * booking goes on saying what the customer booked. Older bookings fall back to the listing as it is now.
 */
export function bookedOption(configuration: Prisma.JsonValue, now: { name: string; subtitle?: string }): BookedOption {
  const agreed = agreedSchema.safeParse(configuration);
  if (!agreed.success) return { name: now.name, subtitle: now.subtitle ?? '', includes: [] };
  return { name: agreed.data.optionName, subtitle: agreed.data.optionSubtitle, includes: agreed.data.includes };
}
